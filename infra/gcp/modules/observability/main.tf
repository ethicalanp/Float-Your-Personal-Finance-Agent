variable "project_id" { type = string }
variable "region" { type = string }
variable "api_service_name" { type = string }
variable "api_host" { type = string }
variable "worker_job_name" { type = string }
variable "cloud_sql_instance_name" { type = string }
variable "alert_notification_email" { type = string }
variable "billing_account_id" { type = string }
variable "budget_amount_inr" { type = number }

resource "google_monitoring_notification_channel" "email" {
  count        = var.alert_notification_email != "" ? 1 : 0
  project      = var.project_id
  display_name = "Float Ops Email"
  type         = "email"
  labels = {
    email_address = var.alert_notification_email
  }
}

locals {
  notification_channels = var.alert_notification_email != "" ? [google_monitoring_notification_channel.email[0].id] : []
}

resource "google_monitoring_uptime_check_config" "api_ready" {
  project      = var.project_id
  display_name = "Float API /ready"
  timeout      = "10s"
  period       = "60s"

  http_check {
    path         = "/ready"
    port         = 443
    use_ssl      = true
    validate_ssl = true
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      project_id = var.project_id
      host       = var.api_host
    }
  }
}

resource "google_monitoring_alert_policy" "api_5xx" {
  project               = var.project_id
  display_name          = "Float API High 5xx Rate"
  combiner              = "OR"
  notification_channels = local.notification_channels

  conditions {
    display_name = "Cloud Run 5xx count > 5 in 5m"
    condition_threshold {
      filter          = "resource.type = \"cloud_run_revision\" AND resource.labels.service_name = \"${var.api_service_name}\" AND metric.type = \"run.googleapis.com/request_count\" AND metric.labels.response_code_class = \"5xx\""
      duration        = "300s"
      comparison      = "COMPARISON_GT"
      threshold_value = 5
      aggregations {
        alignment_period   = "300s"
        per_series_aligner = "ALIGN_SUM"
      }
    }
  }
}

resource "google_monitoring_alert_policy" "api_latency" {
  project               = var.project_id
  display_name          = "Float API High p95 Latency (>3s)"
  combiner              = "OR"
  notification_channels = local.notification_channels

  conditions {
    display_name = "Cloud Run p95 latency > 3000ms"
    condition_threshold {
      filter          = "resource.type = \"cloud_run_revision\" AND resource.labels.service_name = \"${var.api_service_name}\" AND metric.type = \"run.googleapis.com/request_latencies\""
      duration        = "300s"
      comparison      = "COMPARISON_GT"
      threshold_value = 3000
      aggregations {
        alignment_period   = "300s"
        per_series_aligner = "ALIGN_PERCENTILE_95"
      }
    }
  }
}

resource "google_monitoring_alert_policy" "cloud_sql_cpu" {
  project               = var.project_id
  display_name          = "Float Cloud SQL High CPU (>80%)"
  combiner              = "OR"
  notification_channels = local.notification_channels

  conditions {
    display_name = "Cloud SQL CPU utilization > 80%"
    condition_threshold {
      filter          = "resource.type = \"cloudsql_database\" AND metric.type = \"cloudsql.googleapis.com/database/cpu/utilization\""
      duration        = "300s"
      comparison      = "COMPARISON_GT"
      threshold_value = 0.8
      aggregations {
        alignment_period   = "300s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }
}

resource "google_monitoring_alert_policy" "cloud_sql_disk" {
  project               = var.project_id
  display_name          = "Float Cloud SQL High Storage (>80%)"
  combiner              = "OR"
  notification_channels = local.notification_channels

  conditions {
    display_name = "Cloud SQL disk utilization > 80%"
    condition_threshold {
      filter          = "resource.type = \"cloudsql_database\" AND metric.type = \"cloudsql.googleapis.com/database/disk/utilization\""
      duration        = "300s"
      comparison      = "COMPARISON_GT"
      threshold_value = 0.8
      aggregations {
        alignment_period   = "300s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }
}

resource "google_monitoring_alert_policy" "worker_failures" {
  project               = var.project_id
  display_name          = "Float Worker Job Failure"
  combiner              = "OR"
  notification_channels = local.notification_channels

  conditions {
    display_name = "Cloud Run Job failed executions > 0"
    condition_threshold {
      filter          = "resource.type = \"cloud_run_job\" AND resource.labels.job_name = \"${var.worker_job_name}\" AND metric.type = \"run.googleapis.com/job/completed_execution_count\" AND metric.labels.result = \"failed\""
      duration        = "60s"
      comparison      = "COMPARISON_GT"
      threshold_value = 0
      aggregations {
        alignment_period   = "300s"
        per_series_aligner = "ALIGN_SUM"
      }
    }
  }
}

resource "google_billing_budget" "monthly" {
  count           = var.billing_account_id != "" ? 1 : 0
  billing_account = var.billing_account_id
  display_name    = "Float Monthly Budget (${var.project_id})"

  budget_filter {
    projects = ["projects/${var.project_id}"]
  }

  amount {
    specified_amount {
      currency_code = "INR"
      units         = tostring(var.budget_amount_inr)
    }
  }

  threshold_rules { threshold_percent = 0.5 }
  threshold_rules { threshold_percent = 0.8 }
  threshold_rules { threshold_percent = 1.0 }
}
