variable "aws_region" {
  description = "AWS region where resources will be created."
  type        = string
}

variable "project" {
  description = "Project prefix used for naming."
  type        = string
  default     = "fast-price-v2"
}

variable "environment" {
  description = "Environment name."
  type        = string
  default     = "prod"
}

variable "vpc_id" {
  description = "VPC ID for ALB and ECS."
  type        = string
}

variable "alb_subnet_ids" {
  description = "Public subnet IDs for ALB."
  type        = list(string)
}

variable "ecs_subnet_ids" {
  description = "Private subnet IDs for ECS tasks."
  type        = list(string)
}

variable "alb_ingress_cidrs" {
  description = "CIDRs allowed to reach ALB HTTPS listener."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "acm_certificate_arn" {
  description = "ACM certificate ARN for ALB HTTPS listener."
  type        = string
}

variable "cloudfront_acm_certificate_arn" {
  description = "ACM certificate ARN in us-east-1 for CloudFront."
  type        = string
}

variable "domain_aliases" {
  description = "CloudFront aliases (for example fast-price.com, www.fast-price.com)."
  type        = list(string)
  default     = []
}

variable "ecr_repository_name" {
  description = "ECR repository name for backend image."
  type        = string
  default     = "fast-price-v2-backend"
}

variable "frontend_bucket_name" {
  description = "S3 bucket name for frontend artifacts."
  type        = string
}

variable "ecs_task_cpu" {
  description = "Fargate task CPU."
  type        = number
  default     = 1024
}

variable "ecs_task_memory" {
  description = "Fargate task memory (MiB)."
  type        = number
  default     = 2048
}

variable "ecs_desired_count" {
  description = "Desired number of backend tasks."
  type        = number
  default     = 2
}

variable "backend_container_name" {
  description = "Container name in ECS task definition."
  type        = string
  default     = "backend-v2"
}

variable "backend_container_port" {
  description = "Backend container port."
  type        = number
  default     = 5000
}

variable "backend_container_image" {
  description = "Container image URI for backend (ECR image URI:tag)."
  type        = string
}

variable "backend_environment" {
  description = "Non-sensitive backend environment variables."
  type        = map(string)
  default     = {}
}

variable "backend_secrets" {
  description = "Sensitive backend env vars. Map ENV_NAME => Secrets Manager ARN or ARN:json-key."
  type        = map(string)
  default     = {}
}

variable "backend_secret_arns_for_execution_role" {
  description = "Secrets Manager secret ARNs that ECS execution role can read."
  type        = list(string)
  default     = []
}

variable "github_repository" {
  description = "GitHub repository in owner/name format."
  type        = string
  default     = "Locottus/etiquetas"
}

variable "create_github_oidc_provider" {
  description = "Create the GitHub OIDC provider in IAM. Set false if it already exists."
  type        = bool
  default     = false
}

variable "github_oidc_provider_arn" {
  description = "Existing GitHub OIDC provider ARN when create_github_oidc_provider=false."
  type        = string
  default     = ""
}

