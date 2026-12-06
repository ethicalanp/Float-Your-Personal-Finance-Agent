variable "project_id" {
  type = string
}

variable "github_repository" {
  type = string
}

variable "dvc_bucket_name" {
  type = string
}

variable "exports_bucket_name" {
  type = string
}

variable "secret_ids" {
  type = map(string)
}

resource "google_service_account" "api" {
  project      = var.project_id
  account_id   = "float-api"
  display_name = "Float API Cloud Run Service"
}

resource "google_service_account" "web" {
  project      = var.project_id
  account_id   = "float-web"
  display_name = "Float Web Cloud Run Service"
}

resource "google_service_account" "worker" {
  project      = var.project_id
  account_id   = "float-worker"
  display_name = "Float Background Worker Job"
}

resource "google_service_account" "migrate" {
  project      = var.project_id
  account_id   = "float-migrate"
  display_name = "Float Alembic Migration Job"
}

resource "google_service_account" "ci_deployer" {
  project      = var.project_id
  account_id   = "float-ci-deployer"
  display_name = "Float GitHub Actions WIF Deployer"
}

# Least-privilege Secret Manager bindings
locals {
  api_secrets = ["database_url", "jwt_secret_key", "groq_api_key", "sentry_dsn"]
  job_secrets = ["database_url", "jwt_secret_key"]
}

resource "google_secret_manager_secret_iam_member" "api_access" {
  for_each  = toset(local.api_secrets)
  project   = var.project_id
  secret_id = var.secret_ids[each.value]
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api.email}"
}

resource "google_secret_manager_secret_iam_member" "worker_access" {
  for_each  = toset(local.job_secrets)
  project   = var.project_id
  secret_id = var.secret_ids[each.value]
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.worker.email}"
}

resource "google_secret_manager_secret_iam_member" "migrate_access" {
  for_each  = toset(local.job_secrets)
  project   = var.project_id
  secret_id = var.secret_ids[each.value]
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.migrate.email}"
}

# Bucket IAM: API writes exports; Worker reads/writes exports if needed
resource "google_storage_bucket_iam_member" "api_exports" {
  bucket = var.exports_bucket_name
  role   = "roles/storage.objectUser"
  member = "serviceAccount:${google_service_account.api.email}"
}

# Logging writer for all runtime SAs
resource "google_project_iam_member" "runtime_log_writer" {
  for_each = {
    api     = google_service_account.api.email
    web     = google_service_account.web.email
    worker  = google_service_account.worker.email
    migrate = google_service_account.migrate.email
  }
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = "serviceAccount:${each.value}"
}

# Workload Identity Federation for GitHub Actions (zero JSON key files)
resource "google_iam_workload_identity_pool" "github" {
  project                   = var.project_id
  workload_identity_pool_id = "float-github-pool"
  display_name              = "GitHub Actions Pool"
}

resource "google_iam_workload_identity_pool_provider" "github_oidc" {
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-oidc"
  display_name                       = "GitHub OIDC"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.actor"      = "assertion.actor"
    "attribute.repository" = "assertion.repository"
  }

  attribute_condition = "assertion.repository == '${var.github_repository}'"
}

resource "google_service_account_iam_member" "ci_wif_user" {
  service_account_id = google_service_account.ci_deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_repository}"
}

resource "google_project_iam_member" "ci_roles" {
  for_each = toset([
    "roles/artifactregistry.writer",
    "roles/run.developer",
    "roles/iam.serviceAccountUser",
  ])
  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.ci_deployer.email}"
}

output "api_service_account_email" {
  value = google_service_account.api.email
}

output "web_service_account_email" {
  value = google_service_account.web.email
}

output "worker_service_account_email" {
  value = google_service_account.worker.email
}

output "migrate_service_account_email" {
  value = google_service_account.migrate.email
}

output "ci_deployer_service_account_email" {
  value = google_service_account.ci_deployer.email
}

output "workload_identity_provider" {
  value = google_iam_workload_identity_pool_provider.github_oidc.name
}
