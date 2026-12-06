variable "project_id" { type = string }
variable "region" { type = string }
variable "environment" { type = string }
variable "vpc_id" { type = string }
variable "subnet_id" { type = string }
variable "api_image" { type = string }
variable "web_image" { type = string }
variable "api_service_account" { type = string }
variable "web_service_account" { type = string }
variable "worker_service_account" { type = string }
variable "migrate_service_account" { type = string }
variable "secret_names" { type = map(string) }
variable "allowed_hosts" { type = string }
variable "cors_allowed_origins" { type = string }
variable "trusted_proxy_hosts" { type = string }
variable "min_supported_app_version" { type = string }
variable "latest_app_version" { type = string }
variable "app_update_url" { type = string }

locals {
  api_env = {
    PFA_APP_ENV                   = var.environment
    PFA_DEBUG                     = "false"
    PFA_LOG_LEVEL                 = "INFO"
    PFA_ALLOWED_HOSTS             = var.allowed_hosts
    PFA_CORS_ALLOWED_ORIGINS      = var.cors_allowed_origins
    PFA_TRUSTED_PROXY_HOSTS       = var.trusted_proxy_hosts
    PFA_MIN_SUPPORTED_APP_VERSION = var.min_supported_app_version
    PFA_LATEST_APP_VERSION        = var.latest_app_version
    PFA_APP_UPDATE_URL            = var.app_update_url
    PFA_SMS_PROVIDER              = "fake"
    PFA_PAYMENT_PROVIDER          = "disabled"
    PFA_ERROR_TRACKING_ENABLED    = "false"
    HF_HUB_OFFLINE                = "1"
    TRANSFORMERS_OFFLINE          = "1"
  }

  web_env = {
    HOSTNAME            = "0.0.0.0"
    PORT                = "3000"
    NEXT_PUBLIC_API_URL = google_cloud_run_v2_service.api.uri
  }

  migrate_env = {
    PFA_APP_ENV = var.environment
  }

  worker_env = {
    PFA_APP_ENV          = var.environment
    HF_HUB_OFFLINE       = "1"
    TRANSFORMERS_OFFLINE = "1"
  }
}

resource "google_artifact_registry_repository" "float" {
  project       = var.project_id
  location      = var.region
  repository_id = "float"
  format        = "DOCKER"
  description   = "Float API and Web container images"
}

resource "google_cloud_run_v2_service" "api" {
  project  = var.project_id
  name     = "float-api-${var.environment}"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account                  = var.api_service_account
    max_instance_request_concurrency = 20

    scaling {
      min_instance_count = 1
      max_instance_count = 3
    }

    vpc_access {
      network_interfaces {
        network    = var.vpc_id
        subnetwork = var.subnet_id
      }
      egress = "PRIVATE_RANGES_ONLY"
    }

    containers {
      image = var.api_image

      resources {
        limits = {
          cpu    = "2"
          memory = "2Gi"
        }
        startup_cpu_boost = true
      }

      ports {
        container_port = 8000
      }

      startup_probe {
        http_get {
          path = "/ready"
          port = 8000
        }
        initial_delay_seconds = 10
        period_seconds        = 5
        failure_threshold     = 6
      }

      liveness_probe {
        http_get {
          path = "/ready"
          port = 8000
        }
        period_seconds = 30
      }

      dynamic "env" {
        for_each = local.api_env
        content {
          name  = env.key
          value = env.value
        }
      }

      env {
        name = "PFA_DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = var.secret_names["database_url"]
            version = "latest"
          }
        }
      }
      env {
        name = "PFA_JWT_SECRET_KEY"
        value_source {
          secret_key_ref {
            secret  = var.secret_names["jwt_secret_key"]
            version = "latest"
          }
        }
      }
      env {
        name = "PFA_GROQ_API_KEY"
        value_source {
          secret_key_ref {
            secret  = var.secret_names["groq_api_key"]
            version = "latest"
          }
        }
      }
    }
  }
}

resource "google_cloud_run_v2_service_iam_member" "api_public" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.api.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_service" "web" {
  project  = var.project_id
  name     = "float-web-${var.environment}"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = var.web_service_account

    scaling {
      min_instance_count = 0
      max_instance_count = 3
    }

    containers {
      image = var.web_image

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
      }

      ports {
        container_port = 3000
      }

      dynamic "env" {
        for_each = local.web_env
        content {
          name  = env.key
          value = env.value
        }
      }
    }
  }
}

resource "google_cloud_run_v2_service_iam_member" "web_public" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.web.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_job" "migrate" {
  project  = var.project_id
  name     = "float-migrate-${var.environment}"
  location = var.region

  template {
    template {
      service_account = var.migrate_service_account
      max_retries     = 1
      timeout         = "600s"

      vpc_access {
        network_interfaces {
          network    = var.vpc_id
          subnetwork = var.subnet_id
        }
        egress = "PRIVATE_RANGES_ONLY"
      }

      containers {
        image   = var.api_image
        command = ["python", "-m", "alembic", "upgrade", "head"]

        resources {
          limits = {
            cpu    = "1"
            memory = "1Gi"
          }
        }

        dynamic "env" {
          for_each = local.migrate_env
          content {
            name  = env.key
            value = env.value
          }
        }
        env {
          name = "PFA_DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = var.secret_names["database_url"]
              version = "latest"
            }
          }
        }
        env {
          name = "PFA_JWT_SECRET_KEY"
          value_source {
            secret_key_ref {
              secret  = var.secret_names["jwt_secret_key"]
              version = "latest"
            }
          }
        }
      }
    }
  }
}

resource "google_cloud_run_v2_job" "worker" {
  project  = var.project_id
  name     = "float-worker-${var.environment}"
  location = var.region

  template {
    template {
      service_account = var.worker_service_account
      max_retries     = 1
      timeout         = "600s"

      vpc_access {
        network_interfaces {
          network    = var.vpc_id
          subnetwork = var.subnet_id
        }
        egress = "PRIVATE_RANGES_ONLY"
      }

      containers {
        image   = var.api_image
        command = ["python", "-m", "app.worker", "--once"]

        resources {
          limits = {
            cpu    = "1"
            memory = "1Gi"
          }
        }

        dynamic "env" {
          for_each = local.worker_env
          content {
            name  = env.key
            value = env.value
          }
        }
        env {
          name = "PFA_DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = var.secret_names["database_url"]
              version = "latest"
            }
          }
        }
        env {
          name = "PFA_JWT_SECRET_KEY"
          value_source {
            secret_key_ref {
              secret  = var.secret_names["jwt_secret_key"]
              version = "latest"
            }
          }
        }
      }
    }
  }
}

resource "google_cloud_run_v2_job_iam_member" "worker_scheduler_invoker" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_job.worker.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.worker_service_account}"
}

resource "google_cloud_scheduler_job" "worker_trigger" {
  project   = var.project_id
  region    = var.region
  name      = "float-worker-trigger-${var.environment}"
  schedule  = "*/15 * * * *"
  time_zone = "Asia/Kolkata"

  http_target {
    http_method = "POST"
    uri         = "https://${var.region}-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${var.project_id}/jobs/${google_cloud_run_v2_job.worker.name}:run"

    oauth_token {
      service_account_email = var.worker_service_account
    }
  }
}

output "api_service_name" { value = google_cloud_run_v2_service.api.name }
output "api_url" { value = google_cloud_run_v2_service.api.uri }
output "web_url" { value = google_cloud_run_v2_service.web.uri }
output "worker_job_name" { value = google_cloud_run_v2_job.worker.name }
output "artifact_registry_url" {
  value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.float.repository_id}"
}
