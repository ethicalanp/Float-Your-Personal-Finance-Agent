variable "project_id" {
  type = string
}

variable "region" {
  type = string
}

variable "environment" {
  type = string
}

variable "network_id" {
  type = string
}

variable "private_vpc_connection" {
  type = any
}

variable "db_tier" {
  type = string
}

variable "db_disk_size_gb" {
  type = number
}

variable "db_deletion_protection" {
  type = bool
}

resource "google_sql_database_instance" "postgres" {
  project             = var.project_id
  name                = "float-${var.environment}-pg17"
  region              = var.region
  database_version    = "POSTGRES_17"
  deletion_protection = var.db_deletion_protection

  settings {
    tier              = var.db_tier
    edition           = "ENTERPRISE"
    availability_type = "ZONAL"
    disk_type         = "PD_SSD"
    disk_size         = var.db_disk_size_gb
    disk_autoresize   = true

    ip_configuration {
      ipv4_enabled                                  = false
      private_network                               = var.network_id
      enable_private_path_for_google_cloud_services = true
    }

    backup_configuration {
      enabled                        = true
      start_time                     = "20:30" # 02:00 IST
      point_in_time_recovery_enabled = true
      transaction_log_retention_days = 7
      backup_retention_settings {
        retained_backups = 7
        retention_unit   = "COUNT"
      }
    }

    database_flags {
      name  = "cloudsql.enable_pgvector"
      value = "on"
    }

    maintenance_window {
      day          = 7
      hour         = 21
      update_track = "stable"
    }
  }

  depends_on = [var.private_vpc_connection]
}

resource "google_sql_database" "float_db" {
  project  = var.project_id
  name     = "float"
  instance = google_sql_database_instance.postgres.name
}

resource "google_sql_user" "float_user" {
  project  = var.project_id
  name     = "float"
  instance = google_sql_database_instance.postgres.name
  # Password is set out-of-band in Cloud Shell / Secret Manager (never stored in Terraform state/files)
  password = "CHANGE_IMMEDIATELY_VIA_GCLOUD_SQL_USERS_SET_PASSWORD"

  lifecycle {
    ignore_changes = [password]
  }
}

output "instance_name" {
  value = google_sql_database_instance.postgres.name
}

output "connection_name" {
  value = google_sql_database_instance.postgres.connection_name
}

output "private_ip_address" {
  value = google_sql_database_instance.postgres.private_ip_address
}
