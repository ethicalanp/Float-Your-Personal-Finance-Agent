module "apis" {
  source     = "./modules/apis"
  project_id = var.project_id
}

module "networking" {
  source     = "./modules/networking"
  project_id = var.project_id
  region     = var.region
  depends_on = [module.apis]
}

module "storage" {
  source      = "./modules/storage"
  project_id  = var.project_id
  region      = var.region
  environment = var.environment
  depends_on  = [module.apis]
}

module "secrets" {
  source     = "./modules/secrets"
  project_id = var.project_id
  depends_on = [module.apis]
}

module "database" {
  source                 = "./modules/database"
  project_id             = var.project_id
  region                 = var.region
  environment            = var.environment
  network_id             = module.networking.vpc_id
  private_vpc_connection = module.networking.private_vpc_connection
  db_tier                = var.db_tier
  db_disk_size_gb        = var.db_disk_size_gb
  db_deletion_protection = var.db_deletion_protection
}

module "iam" {
  source              = "./modules/iam"
  project_id          = var.project_id
  github_repository   = var.github_repository
  dvc_bucket_name     = module.storage.dvc_bucket_name
  exports_bucket_name = module.storage.exports_bucket_name
  secret_ids          = module.secrets.secret_ids
  depends_on          = [module.apis]
}

module "cloud_run" {
  source                    = "./modules/cloud_run"
  project_id                = var.project_id
  region                    = var.region
  environment               = var.environment
  vpc_id                    = module.networking.vpc_id
  subnet_id                 = module.networking.run_subnet_id
  api_image                 = var.api_image
  web_image                 = var.web_image
  api_service_account       = module.iam.api_service_account_email
  web_service_account       = module.iam.web_service_account_email
  worker_service_account    = module.iam.worker_service_account_email
  migrate_service_account   = module.iam.migrate_service_account_email
  secret_names              = module.secrets.secret_names
  allowed_hosts             = var.allowed_hosts
  cors_allowed_origins      = var.cors_allowed_origins
  trusted_proxy_hosts       = var.trusted_proxy_hosts
  min_supported_app_version = var.min_supported_app_version
  latest_app_version        = var.latest_app_version
  app_update_url            = var.app_update_url
  depends_on                = [module.database, module.iam]
}

module "observability" {
  source                   = "./modules/observability"
  project_id               = var.project_id
  region                   = var.region
  api_service_name         = module.cloud_run.api_service_name
  api_host                 = replace(module.cloud_run.api_url, "https://", "")
  worker_job_name          = module.cloud_run.worker_job_name
  cloud_sql_instance_name  = module.database.instance_name
  alert_notification_email = var.alert_notification_email
  billing_account_id       = var.billing_account_id
  budget_amount_inr        = var.budget_amount_inr
  depends_on               = [module.cloud_run]
}
