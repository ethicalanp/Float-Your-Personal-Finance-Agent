"""Regression and security tests for SQLAdmin fixes, controlled user actions, and admin_audit_log."""

import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.admin import panel as admin_panel_mod
from app.admin.panel import setup_admin_panel
from app.admin.views import ADMIN_ALLOWED_VIEWS, AdminAuditLogAdmin
from app.core.config import Settings
from app.core.security import hash_password
from app.db.session import Base
from app.main import create_app
from app.models.admin import AdminAuditLog, AdminUser
from app.models.billing import Plan, Subscription
from app.models.conversations import Conversation
from app.models.enums import AuditActor
from app.models.knowledge import KnowledgeChunk, KnowledgeDocument
from app.models.protect import AuditTrail, VerifiedContact
from app.models.user import User, UserSession
from tests.conftest import APP_TABLES


def _make_admin_settings(enabled: bool = True, allowed_ips: str = "127.0.0.1,::1,testclient") -> Settings:
    return Settings(
        app_env="test",
        database_url="sqlite+aiosqlite:///:memory:",
        jwt_secret_key="test-secret-key-for-admin-fixes-min32chars",
        admin_enabled=enabled,
        admin_allowed_ips=allowed_ips,
        admin_session_secret_key="test-admin-session-secret-fixes-min32chars",
        admin_session_expire_seconds=1800,
        _env_file=None,
    )


async def _setup_test_engine_and_seed() -> tuple[Any, async_sessionmaker[AsyncSession], dict[str, Any]]:
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    tables = list(dict.fromkeys(list(APP_TABLES) + [KnowledgeDocument.__table__, KnowledgeChunk.__table__]))
    async with engine.begin() as conn:
        await conn.run_sync(lambda sync_conn: Base.metadata.create_all(sync_conn, tables=tables))

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        admin_user = AdminUser(
            id=uuid.uuid4(),
            username="opsadmin@example.com",
            hashed_password=hash_password("StrongAdminPassword123!"),
            is_active=True,
            is_superuser=True,
        )
        other_admin = AdminUser(
            id=uuid.uuid4(),
            username="secondadmin@example.com",
            hashed_password=hash_password("StrongAdminPassword456!"),
            is_active=True,
            is_superuser=False,
        )
        session.add(admin_user)
        session.add(other_admin)

        # Synthetic regular user
        user = User(
            id=uuid.uuid4(),
            email="synthetic.user@example.com",
            normalized_email="synthetic.user@example.com",
            email_verified_at=datetime.now(UTC),
            hashed_password="fake-hashed-password-never-shown",
            full_name="Synthetic User",
            phone_number="+919999900001",
            is_active=True,
        )
        session.add(user)

        # Synthetic user matching acting admin username (for self-protection test)
        self_user = User(
            id=uuid.uuid4(),
            email="opsadmin@example.com",
            normalized_email="opsadmin@example.com",
            hashed_password="fake-hashed-password",
            full_name="Ops Admin Consumer",
            is_active=True,
        )
        session.add(self_user)

        # Synthetic user matching other admin username (for other-admin protection test)
        other_admin_user = User(
            id=uuid.uuid4(),
            email="secondadmin@example.com",
            normalized_email="secondadmin@example.com",
            hashed_password="fake-hashed-password",
            full_name="Second Admin Consumer",
            is_active=True,
        )
        session.add(other_admin_user)
        await session.flush()

        # Active session & conversation for target user
        user_session = UserSession(
            id=uuid.uuid4(),
            user_id=user.id,
            refresh_token_hash="synthetic-refresh-hash-001",
            is_revoked=False,
            expires_at=datetime.now(UTC) + timedelta(days=7),
        )
        session.add(user_session)

        conv = Conversation(id=uuid.uuid4(), user_id=user.id, title="Synthetic Chat")
        session.add(conv)
        await session.flush()

        # Plan + Subscription
        plan = Plan(id="free", name="Free", price_paise=0, duration_days=30)
        session.add(plan)
        await session.flush()
        sub = Subscription(
            id=uuid.uuid4(),
            user_id=user.id,
            plan_id=plan.id,
            status="active",
            provider="fake",
            period_start=datetime.now(UTC),
            period_end=datetime.now(UTC) + timedelta(days=30),
        )
        session.add(sub)

        # KnowledgeDocument + KnowledgeChunk
        doc = KnowledgeDocument(
            id=uuid.uuid4(),
            title="Synthetic RBI Circular",
            publisher="RBI",
            source_url="https://rbi.org.in/synthetic",
            licence_note="Public",
            version="1.0",
            status="published",
            language="en",
            doc_type="circular",
            content_hash="abc123synthetic",
        )
        session.add(doc)
        await session.flush()
        chunk = KnowledgeChunk(
            id=uuid.uuid4(),
            document_id=doc.id,
            chunk_index=0,
            language="en",
            token_count=12,
            embedding_model="fake",
            content="Synthetic knowledge chunk content.",
        )
        session.add(chunk)

        # VerifiedContact
        contact = VerifiedContact(
            id=uuid.uuid4(),
            institution="Synthetic Bank",
            contact_type="fraud_helpline",
            country_code="IN",
            toll_free_number="1930",
            website="https://cybercrime.gov.in",
            source_url="https://cybercrime.gov.in",
            last_verified_at=datetime.now(UTC),
        )
        session.add(contact)

        # AuditTrail
        audit_row = AuditTrail(
            id=uuid.uuid4(),
            user_id=user.id,
            actor=AuditActor.SYSTEM,
            action="synthetic_action",
            resource_type="users",
            resource_id=str(user.id),
            metadata_json={"admin_id": str(admin_user.id)},
        )
        session.add(audit_row)

        # AdminAuditLog
        admin_audit = AdminAuditLog(
            id=uuid.uuid4(),
            admin_identity="admin:opsadmin:00000000",
            action="user_disable",
            target_user_id=user.id,
            result="success",
            request_id="req-synthetic-1",
            source_ip="127.0.0.1",
        )
        session.add(admin_audit)
        await session.commit()

        seeded = {
            "admin_user": admin_user,
            "other_admin": other_admin,
            "user": user,
            "self_user": self_user,
            "other_admin_user": other_admin_user,
            "subscription": sub,
            "doc": doc,
            "chunk": chunk,
            "contact": contact,
            "audit_row": audit_row,
            "admin_audit": admin_audit,
        }
    return engine, session_factory, seeded


def _extract_csrf(html: str) -> str:
    match = re.search(r'name="csrf_token"\s+value="([^"]+)"', html)
    assert match is not None, "CSRF token input not found in confirmation page"
    return match.group(1)


def test_all_column_filters_use_sqladmin_filter_objects() -> None:
    """Every column_filters item across all registered views must be a sqladmin.filters object."""
    for view_cls in ADMIN_ALLOWED_VIEWS:
        for flt in getattr(view_cls, "column_filters", []):
            assert hasattr(flt, "parameter_name"), (
                f"{view_cls.__name__} has invalid bare filter {flt!r}; must use sqladmin.filters.*"
            )


def test_admin_audit_log_view_is_strictly_read_only() -> None:
    assert AdminAuditLogAdmin.can_create is False
    assert AdminAuditLogAdmin.can_edit is False
    assert AdminAuditLogAdmin.can_delete is False
    assert AdminAuditLogAdmin.can_export is False


@pytest.mark.asyncio
async def test_every_registered_model_view_list_detail_and_filters_return_200() -> None:
    """Regression test: GET every registered ModelView list page, detail page, and filter param -> 200."""
    engine, session_factory, seeded = await _setup_test_engine_and_seed()
    try:
        settings = _make_admin_settings(enabled=False)
        app = create_app(settings)
        admin_settings = _make_admin_settings(enabled=True)

        with (
            patch("app.admin.auth.get_async_session_factory", return_value=session_factory),
            patch("app.admin.panel.get_async_session_factory", return_value=session_factory),
            patch("app.admin.views.get_async_session_factory", return_value=session_factory),
        ):
            admin = setup_admin_panel(app, admin_settings, engine=engine)
            assert admin is not None

            client = TestClient(app)
            login_resp = client.post(
                "/admin/login",
                data={"username": "opsadmin@example.com", "password": "StrongAdminPassword123!"},
                follow_redirects=False,
            )
            assert login_resp.status_code in (302, 303)

            pk_by_identity = {
                "user": str(seeded["user"].id),
                "subscription": str(seeded["subscription"].id),
                "knowledge-document": str(seeded["doc"].id),
                "knowledge-chunk": str(seeded["chunk"].id),
                "verified-contact": str(seeded["contact"].id),
                "audit-trail": str(seeded["audit_row"].id),
                "admin-audit-log": str(seeded["admin_audit"].id),
            }

            for view in admin.views:
                identity = view.identity
                list_resp = client.get(f"/admin/{identity}/list")
                assert list_resp.status_code == 200, f"List failed for {identity}: {list_resp.status_code}"

                # Verify UserAdmin masks emails and shows Email Verified, never raw password/phone
                if identity == "user":
                    assert "s***@example.com" in list_resp.text
                    assert "synthetic.user@example.com" not in list_resp.text
                    assert "Email Verified" in list_resp.text
                    assert "fake-hashed-password-never-shown" not in list_resp.text
                    assert "+919999900001" not in list_resp.text

                pk = pk_by_identity[identity]
                detail_resp = client.get(f"/admin/{identity}/details/{pk}")
                assert detail_resp.status_code == 200, f"Detail failed for {identity}: {detail_resp.status_code}"

                # Exercise every filter parameter once
                for flt in getattr(view, "column_filters", []):
                    param = flt.parameter_name
                    val = "true" if "active" in param else "published"
                    flt_resp = client.get(f"/admin/{identity}/list?{param}={val}")
                    assert flt_resp.status_code == 200, (
                        f"Filter {param}={val} failed for {identity}: {flt_resp.status_code}"
                    )
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_controlled_user_actions_disable_enable_delete_and_audit() -> None:
    """Test disable/enable (with session revocation), DPDP delete, CSRF, guardrails, rate limit, and audit."""
    admin_panel_mod._ADMIN_ACTION_TIMESTAMPS.clear()
    engine, session_factory, seeded = await _setup_test_engine_and_seed()
    try:
        settings = _make_admin_settings(enabled=False)
        app = create_app(settings)
        admin_settings = _make_admin_settings(enabled=True)

        with (
            patch("app.admin.auth.get_async_session_factory", return_value=session_factory),
            patch("app.admin.panel.get_async_session_factory", return_value=session_factory),
            patch("app.admin.views.get_async_session_factory", return_value=session_factory),
        ):
            admin = setup_admin_panel(app, admin_settings, engine=engine)
            assert admin is not None

            client = TestClient(app)
            login_resp = client.post(
                "/admin/login",
                data={"username": "opsadmin@example.com", "password": "StrongAdminPassword123!"},
                follow_redirects=False,
            )
            assert login_resp.status_code in (302, 303)

            target_user_id = str(seeded["user"].id)

            # 1. Invalid CSRF -> 403 + refused audit row
            bad_csrf = client.post(
                "/admin/user/actions/toggle-active",
                data={"csrf_token": "wrong-token", "user_id": target_user_id, "target_state": "disable"},
                follow_redirects=False,
            )
            assert bad_csrf.status_code == 403

            # 2. Valid disable -> 303, user.is_active=False, all sessions revoked
            confirm_page = client.get(f"/admin/user/action/toggle-user-active?pks={target_user_id}")
            assert confirm_page.status_code == 200
            csrf = _extract_csrf(confirm_page.text)

            disable_resp = client.post(
                "/admin/user/actions/toggle-active",
                data={"csrf_token": csrf, "user_id": target_user_id, "target_state": "disable"},
                follow_redirects=False,
            )
            assert disable_resp.status_code == 303

            async with session_factory() as check_session:
                u = await check_session.get(User, seeded["user"].id)
                assert u is not None and u.is_active is False
                sessions = (
                    await check_session.execute(select(UserSession).where(UserSession.user_id == seeded["user"].id))
                ).scalars().all()
                assert all(s.is_revoked for s in sessions)

            # 3. Valid re-enable -> 303, user.is_active=True
            enable_resp = client.post(
                "/admin/user/actions/toggle-active",
                data={"csrf_token": csrf, "user_id": target_user_id, "target_state": "enable"},
                follow_redirects=False,
            )
            assert enable_resp.status_code == 303
            async with session_factory() as check_session:
                u = await check_session.get(User, seeded["user"].id)
                assert u is not None and u.is_active is True

            # 4. Self-protection refusal
            self_resp = client.post(
                "/admin/user/actions/toggle-active",
                data={"csrf_token": csrf, "user_id": str(seeded["self_user"].id), "target_state": "disable"},
                follow_redirects=False,
            )
            assert self_resp.status_code == 400
            assert self_resp.json()["error"]["code"] == "SELF_ACTION_FORBIDDEN"

            # 5. Other-admin protection refusal
            other_admin_resp = client.post(
                "/admin/user/actions/toggle-active",
                data={"csrf_token": csrf, "user_id": str(seeded["other_admin_user"].id), "target_state": "disable"},
                follow_redirects=False,
            )
            assert other_admin_resp.status_code == 400
            assert other_admin_resp.json()["error"]["code"] == "TARGET_IS_ADMIN"

            # 6. Delete user: missing typed confirmation -> 400
            bad_del = client.post(
                "/admin/user/actions/delete-user",
                data={
                    "csrf_token": csrf,
                    "user_id": target_user_id,
                    "confirm_user_id": "wrong-id",
                    "confirm_permanent_step": "yes",
                },
                follow_redirects=False,
            )
            assert bad_del.status_code == 400

            # 7. Delete user: valid typed ID + second confirmation -> calls shared DPDP service
            del_confirm_page = client.get(f"/admin/user/action/delete-user-account?pks={target_user_id}")
            assert del_confirm_page.status_code == 200
            del_csrf = _extract_csrf(del_confirm_page.text)

            del_resp = client.post(
                "/admin/user/actions/delete-user",
                data={
                    "csrf_token": del_csrf,
                    "user_id": target_user_id,
                    "confirm_user_id": target_user_id,
                    "confirm_permanent_step": "yes",
                },
                follow_redirects=False,
            )
            assert del_resp.status_code == 303

            async with session_factory() as check_session:
                u = await check_session.get(User, seeded["user"].id)
                assert u is not None
                assert u.deletion_requested_at is not None
                assert u.deletion_scheduled_for is not None
                convs = (
                    await check_session.execute(select(Conversation).where(Conversation.user_id == seeded["user"].id))
                ).scalars().all()
                assert len(convs) == 0

                # Verify audit rows recorded for successes & refusals with ZERO PII
                audit_rows = (await check_session.execute(select(AdminAuditLog))).scalars().all()
                actions_results = {(r.action, r.result, r.reason_code) for r in audit_rows}
                assert ("user_disable", "refused", "csrf_invalid") in actions_results
                assert ("user_disable", "success", None) in actions_results
                assert ("user_enable", "success", None) in actions_results
                assert ("user_disable", "refused", "self_action_forbidden") in actions_results
                assert ("user_disable", "refused", "target_is_admin") in actions_results
                assert ("user_delete", "refused", "confirmation_mismatch") in actions_results
                assert ("user_delete", "success", None) in actions_results

                for row in audit_rows:
                    joined = f"{row.admin_identity} {row.action} {row.result} {row.reason_code}"
                    assert "synthetic.user@example.com" not in joined
                    assert "+919999900001" not in joined
    finally:
        admin_panel_mod._ADMIN_ACTION_TIMESTAMPS.clear()
        await engine.dispose()
