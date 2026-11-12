# Terraform minimo AWS (V2)

Este stack crea lo minimo para despliegue automatico serverless de V2:

- ECR para imagen backend.
- ECS Fargate (cluster, task definition, service).
- ALB HTTPS para backend.
- S3 para frontends.
- CloudFront con rutas:
  - `/*` -> customer
  - `/administrator/*` -> admin
  - `/api/v2/*` -> ALB/ECS backend
- Rol IAM OIDC para GitHub Actions.

## Archivos

- [versions.tf](./versions.tf)
- [variables.tf](./variables.tf)
- [main.tf](./main.tf)
- [outputs.tf](./outputs.tf)
- [terraform.tfvars.example](./terraform.tfvars.example)

## Uso rapido

1. Copiar ejemplo:

```bash
cp terraform.tfvars.example terraform.tfvars
```

2. Ajustar `terraform.tfvars` con IDs/ARN reales.

3. Aplicar:

```bash
terraform init
terraform plan
terraform apply
```

4. Copiar outputs a GitHub repo settings:

- Secret:
  - `AWS_ROLE_TO_ASSUME` <- `github_actions_role_arn`
- Variables:
  - `AWS_REGION`
  - `V2_ECR_REPOSITORY` <- `ecr_repository_name`
  - `V2_ECS_CLUSTER` <- `ecs_cluster_name`
  - `V2_ECS_SERVICE` <- `ecs_service_name`
  - `V2_ECS_TASK_FAMILY` <- `ecs_task_family`
  - `V2_ECS_CONTAINER_NAME` <- `ecs_container_name`
  - `V2_ECS_SUBNETS` <- `ecs_subnets_csv`
  - `V2_ECS_SECURITY_GROUPS` <- `ecs_security_groups_csv`
  - `V2_FRONTEND_BUCKET` <- `frontend_bucket_name`
  - `V2_CLOUDFRONT_DISTRIBUTION_ID` <- `cloudfront_distribution_id`

## Notas importantes

- El certificado de CloudFront debe estar en `us-east-1`.
- Para ALB/CloudFront, usa certificados ACM validos del dominio final.
- Los secretos del backend deben vivir en Secrets Manager y mapearse via `backend_secrets`.
- El primer `backend_container_image` puede ser un tag bootstrap; luego lo actualiza CI/CD.

