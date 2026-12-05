variable "project_id" {
  type = string
}

variable "region" {
  type = string
}

resource "google_compute_network" "float_vpc" {
  project                 = var.project_id
  name                    = "float-vpc"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "cloud_run_subnet" {
  project                  = var.project_id
  name                     = "float-run-subnet"
  ip_cidr_range            = "10.10.0.0/24"
  region                   = var.region
  network                  = google_compute_network.float_vpc.id
  private_ip_google_access = true
}

resource "google_compute_global_address" "private_sql_range" {
  project       = var.project_id
  name          = "float-sql-private-range"
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  prefix_length = 20
  network       = google_compute_network.float_vpc.id
}

resource "google_service_networking_connection" "private_vpc_connection" {
  network                 = google_compute_network.float_vpc.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.private_sql_range.name]
}

output "vpc_id" {
  value = google_compute_network.float_vpc.id
}

output "run_subnet_id" {
  value = google_compute_subnetwork.cloud_run_subnet.id
}

output "private_vpc_connection" {
  value = google_service_networking_connection.private_vpc_connection
}
