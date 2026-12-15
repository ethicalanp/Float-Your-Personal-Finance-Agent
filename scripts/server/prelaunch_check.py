#!/usr/bin/env python3
"""Server prelaunch check (Python standard library only).

Validates production/staging .env safety, DNS resolution to this host's public IP,
free ports 80/443, EC2 IMDSv2 IAM role presence (without printing credentials),
and optional ECR image tag existence. Never prints secret values.
"""

from __future__ import annotations

import argparse
import os
import socket
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

INSECURE_DEV_JWT_SECRET = "dev-insecure-secret-key-change-in-production-min32bytes"


def parse_env_file(path: Path) -> dict[str, str]:
    env: dict[str, str] = {}
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        val = val.strip().strip('"').strip("'")
        env[key.strip()] = val
    return env


def _looks_placeholder(val: str) -> bool:
    upper = val.upper()
    return (
        not val.strip()
        or "REPLACE_WITH" in upper
        or val == INSECURE_DEV_JWT_SECRET
        or "CHANGEME" in upper
    )


def validate_env_rules(env: dict[str, str]) -> list[str]:
    errors: list[str] = []

    app_env = env.get("PFA_APP_ENV", "").strip().lower()
    if app_env not in ("production", "staging"):
        errors.append(f"PFA_APP_ENV must be 'production' or 'staging' (got {app_env!r}).")

    if env.get("PFA_DEBUG", "false").strip().lower() in ("true", "1", "yes"):
        errors.append("PFA_DEBUG must be false in production/staging.")

    db_url = env.get("PFA_DATABASE_URL", "")
    if _looks_placeholder(db_url) or "sqlite" in db_url.lower() or not db_url.startswith("postgresql"):
        errors.append("PFA_DATABASE_URL must be a real PostgreSQL URL (non-SQLite, non-placeholder).")

    pg_pass = env.get("POSTGRES_PASSWORD", "")
    if _looks_placeholder(pg_pass) or len(pg_pass) < 12:
        errors.append("POSTGRES_PASSWORD must be set to a strong non-placeholder password.")

    jwt_secret = env.get("PFA_JWT_SECRET_KEY", "")
    if _looks_placeholder(jwt_secret) or len(jwt_secret) < 32:
        errors.append("PFA_JWT_SECRET_KEY must be at least 32 characters and non-placeholder.")

    if env.get("PFA_ADMIN_ENABLED", "false").strip().lower() in ("true", "1", "yes"):
        admin_secret = env.get("PFA_ADMIN_SESSION_SECRET_KEY", "")
        if _looks_placeholder(admin_secret) or len(admin_secret) < 32:
            errors.append("PFA_ADMIN_SESSION_SECRET_KEY must be >= 32 chars when PFA_ADMIN_ENABLED=true.")
        admin_ips = [x.strip() for x in env.get("PFA_ADMIN_ALLOWED_IPS", "").split(",") if x.strip()]
        if not admin_ips or "*" in admin_ips or "0.0.0.0/0" in admin_ips:
            errors.append("PFA_ADMIN_ALLOWED_IPS must be an explicit allowlist when PFA_ADMIN_ENABLED=true.")

    for host_key in ("PFA_ALLOWED_HOSTS", "PFA_TRUSTED_PROXY_HOSTS"):
        vals = [x.strip() for x in env.get(host_key, "").split(",") if x.strip()]
        if not vals or "*" in vals:
            errors.append(f"{host_key} must be non-empty and must not contain '*'.")

    cors_vals = [x.strip() for x in env.get("PFA_CORS_ALLOWED_ORIGINS", "").split(",") if x.strip()]
    if not cors_vals or "*" in cors_vals:
        errors.append("PFA_CORS_ALLOWED_ORIGINS must not be empty or '*'.")
    elif any(not origin.lower().startswith("https://") for origin in cors_vals):
        errors.append("PFA_CORS_ALLOWED_ORIGINS must use https:// origins only (no http://).")

    for dom_key in ("FLOAT_WEB_DOMAIN", "FLOAT_API_DOMAIN"):
        dom = env.get(dom_key, "").strip()
        if not dom or "example.com" in dom or "REPLACE_WITH" in dom.upper():
            errors.append(f"{dom_key} must be set to your real domain (not placeholder).")

    return errors


def check_ports_free(ports: tuple[int, ...] = (80, 443)) -> list[str]:
    errors: list[str] = []
    for port in ports:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(0.5)
            if sock.connect_ex(("127.0.0.1", port)) == 0:
                errors.append(f"Port {port} is already in use; stop conflicting service before Caddy starts.")
    return errors


def _imds_get(path: str, token: str) -> str:
    req = urllib.request.Request(
        f"http://169.254.169.254{path}",
        headers={"X-aws-ec2-metadata-token": token},
    )
    with urllib.request.urlopen(req, timeout=2) as resp:
        return resp.read().decode("utf-8").strip()


def check_imds_and_dns(env: dict[str, str]) -> list[str]:
    errors: list[str] = []
    try:
        tok_req = urllib.request.Request(
            "http://169.254.169.254/latest/api/token",
            method="PUT",
            headers={"X-aws-ec2-metadata-token-ttl-seconds": "60"},
        )
        with urllib.request.urlopen(tok_req, timeout=2) as resp:
            token = resp.read().decode("utf-8").strip()
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        errors.append(f"EC2 IMDSv2 unreachable ({exc}); cannot verify IAM role or public IP.")
        return errors

    try:
        role_name = _imds_get("/latest/meta-data/iam/security-credentials/", token)
        if not role_name:
            errors.append("No IAM instance role attached to EC2 instance.")
    except (urllib.error.URLError, TimeoutError, OSError):
        errors.append("No IAM instance role attached to EC2 instance.")

    try:
        public_ip = _imds_get("/latest/meta-data/public-ipv4", token)
    except (urllib.error.URLError, TimeoutError, OSError):
        public_ip = ""

    if public_ip:
        for dom_key in ("FLOAT_WEB_DOMAIN", "FLOAT_API_DOMAIN"):
            dom = env.get(dom_key, "").strip()
            if not dom:
                continue
            try:
                resolved = {info[4][0] for info in socket.getaddrinfo(dom, None, socket.AF_INET)}
                if public_ip not in resolved:
                    errors.append(f"{dom} resolves to {sorted(resolved)}, expected EC2 public IP {public_ip}.")
            except socket.gaierror as exc:
                errors.append(f"DNS lookup failed for {dom}: {exc}")

    return errors


def check_ecr_tag(registry: str, tag: str, region: str = "ap-south-1") -> list[str]:
    errors: list[str] = []
    if not registry or not tag:
        return errors
    for repo in ("float-api", "float-web"):
        cmd = [
            "aws",
            "ecr",
            "describe-images",
            "--region",
            region,
            "--repository-name",
            repo,
            "--image-ids",
            f"imageTag={tag}",
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if res.returncode != 0:
            errors.append(f"ECR image {registry}/{repo}:{tag} not found or inaccessible.")
    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Prelaunch validation for Float server deployment.")
    parser.add_argument("--env-file", default="/opt/float/.env", help="Path to production .env file")
    parser.add_argument("--ecr-registry", default=os.getenv("ECR_REGISTRY", ""), help="ECR registry URI")
    parser.add_argument("--image-tag", default=os.getenv("IMAGE_TAG", ""), help="Image git SHA tag")
    parser.add_argument("--region", default=os.getenv("AWS_REGION", "ap-south-1"), help="AWS region")
    parser.add_argument("--skip-network", action="store_true", help="Skip IMDSv2, DNS, and ECR network checks")
    parser.add_argument("--skip-ports", action="store_true", help="Skip local ports 80/443 check")
    args = parser.parse_args(argv)

    env_path = Path(args.env_file)
    if not env_path.is_file():
        print(f"[FAIL] Env file not found: {env_path}", file=sys.stderr)
        return 1

    env = parse_env_file(env_path)
    failures = validate_env_rules(env)
    if not args.skip_ports:
        failures.extend(check_ports_free())
    if not args.skip_network:
        failures.extend(check_imds_and_dns(env))
        if args.ecr_registry and args.image_tag:
            failures.extend(check_ecr_tag(args.ecr_registry, args.image_tag, args.region))

    if failures:
        for msg in failures:
            print(f"[FAIL] {msg}", file=sys.stderr)
        return 1

    print("[PASS] Prelaunch checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
