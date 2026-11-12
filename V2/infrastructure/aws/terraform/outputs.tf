output "ecr_repository_name" {
  description = "Use in GitHub variable V2_ECR_REPOSITORY."
  value       = aws_ecr_repository.backend.name
}

output "ecs_cluster_name" {
  description = "Use in GitHub variable V2_ECS_CLUSTER."
  value       = aws_ecs_cluster.main.name
}

output "ecs_service_name" {
  description = "Use in GitHub variable V2_ECS_SERVICE."
  value       = aws_ecs_service.backend.name
}

output "ecs_task_family" {
  description = "Use in GitHub variable V2_ECS_TASK_FAMILY."
  value       = aws_ecs_task_definition.backend.family
}

output "ecs_container_name" {
  description = "Use in GitHub variable V2_ECS_CONTAINER_NAME."
  value       = var.backend_container_name
}

output "ecs_subnets_csv" {
  description = "Use in GitHub variable V2_ECS_SUBNETS."
  value       = join(",", var.ecs_subnet_ids)
}

output "ecs_security_groups_csv" {
  description = "Use in GitHub variable V2_ECS_SECURITY_GROUPS."
  value       = aws_security_group.ecs.id
}

output "frontend_bucket_name" {
  description = "Use in GitHub variable V2_FRONTEND_BUCKET."
  value       = aws_s3_bucket.frontend.bucket
}

output "cloudfront_distribution_id" {
  description = "Use in GitHub variable V2_CLOUDFRONT_DISTRIBUTION_ID."
  value       = aws_cloudfront_distribution.frontend.id
}

output "cloudfront_domain_name" {
  description = "CloudFront domain name."
  value       = aws_cloudfront_distribution.frontend.domain_name
}

output "backend_alb_dns_name" {
  description = "ALB DNS for backend origin."
  value       = aws_lb.api.dns_name
}

output "github_actions_role_arn" {
  description = "Set this value in GitHub secret AWS_ROLE_TO_ASSUME."
  value       = aws_iam_role.github_actions.arn
}

