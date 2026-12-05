output "api_url" {
  description = "Default run.app URL for Float API."
  value       = module.cloud_run.api_url
}

output "web_url" {
  description = "Default run.app URL for Float Web."
  value       = module.cloud_run.web_url
}

output "artifact_registry_repository" {
  description = "Artifact Registry Docker repository path."
  value       = module.cloud_run.artifact_registry_url
}

output "cloud_sql_private_ip" {
  description = "Cloud SQL private IP address."
  value       = module.database.private_ip_address
}

output "cloud_sql_connection_name" {
  description = "Cloud SQL instance connection name."
  value       = module.database.connection_name
}

output "dvc_bucket_url" {
  description = "GCS DVC remote URL."
  value       = "gs://${module.storage.dvc_bucket_name}"
}

output "exports_bucket_url" {
  description = "GCS exports bucket URL."
  value       = "gs://${module.storage.exports_bucket_name}"
}

output "workload_identity_provider" {
  description = "GitHub Actions Workload Identity Provider resource name."
  value       = module.iam.workload_identity_provider
}

output "ci_deployer_service_account" {
  description = "Least-privilege CI deployer service account email."
  value       = module.iam.ci_deployer_service_account_email
}
