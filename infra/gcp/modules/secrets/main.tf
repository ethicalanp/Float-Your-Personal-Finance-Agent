variable "project_id" {
  type = string
}

locals {
  secret_names = {
    database_url           = "pfa-database-url"
    jwt_secret_key         = "pfa-jwt-secret-key"
    groq_api_key           = "pfa-groq-api-key"
    admin_session_secret   = "pfa-admin-session-secret-key"
    sentry_dsn             = "pfa-sentry-dsn"
  }
}

# Empty Secret Manager placeholders only — populate versions out-of-band via `gcloud secrets versions add`
resource "google_secret_manager_secret" "placeholders" {
  for_each  = local.secret_names
  project   = var.project_id
  secret_id = each.value

  replication {
    auto {}
  }
}

output "secret_names" {
  value = local.secret_names
}

output "secret_ids" {
  value = { for k, v in google_secret_manager_secret.placeholders : k => v.secret_id }
}
