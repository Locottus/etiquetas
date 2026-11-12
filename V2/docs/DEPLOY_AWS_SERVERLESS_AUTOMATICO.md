# Deploy AWS serverless automatico (V2)

Esta guia deja V2 con despliegue automatico en AWS sin pasos manuales de build/deploy por release.

## Arquitectura recomendada

- Frontend customer + admin: `S3 + CloudFront`.
- Backend V2 contenedor: `ECS Fargate + ECR`.
- Base de datos: `Aurora PostgreSQL Serverless v2` (o RDS PostgreSQL).
- Secretos: `AWS Secrets Manager`.
- TLS: `ACM` en CloudFront/ALB.

## Pipelines incluidos en este repositorio

- Backend (ECS): [v2-backend-deploy-ecs.yml](../../.github/workflows/v2-backend-deploy-ecs.yml)
- Frontends (S3/CloudFront): [v2-frontends-deploy-s3-cloudfront.yml](../../.github/workflows/v2-frontends-deploy-s3-cloudfront.yml)
- Terraform bootstrap minimo: [infrastructure/aws/terraform/README.md](../infrastructure/aws/terraform/README.md)

Ambos usan OIDC de GitHub Actions (sin llaves AWS estaticas).

## 1) Prerequisitos de infraestructura (una sola vez)

1. Crear repositorio ECR para backend V2.
2. Crear cluster ECS Fargate, task definition y service.
3. Crear bucket S3 para frontends V2.
4. Crear distribucion CloudFront con:
   - `/*` -> S3 (customer).
   - `/administrator/*` -> S3 (mismo bucket, prefijo `administrator/`).
   - `/api/v2/*` -> ALB que enruta a ECS service.
5. Crear rol IAM para GitHub OIDC con permisos minimos:
   - ECR push.
   - ECS describe/register/update/run-task.
   - CloudFront invalidation.
   - S3 sync (Put/Delete/List en bucket frontend).
6. Definir variables de entorno y secretos de backend en ECS task definition
   (no en GitHub), por ejemplo:
   - `V2_JWT_SECRET`
   - `V2_SECRET_ENCRYPTION_KEY`
   - `V2_DB_*` o `DATABASE_URL`
   - `V2_BOOTSTRAP_ADMIN_*`
   - `V2_CORS_ORIGINS`, `V2_DEMO_MODE=false`, etc.

### Opcion recomendada: provisionar con Terraform

En lugar de crear todo a mano, usar el stack en [infrastructure/aws/terraform/](../infrastructure/aws/terraform/):

1. Copiar `terraform.tfvars.example` a `terraform.tfvars`.
2. Completar VPC/subnets/certificados/secretos.
3. Ejecutar `terraform init && terraform plan && terraform apply`.
4. Pasar outputs a GitHub (secretos/variables) como se indica en esa guia.

## 2) Configurar GitHub (repo settings)

### Secretos (Actions -> Secrets and variables -> Actions -> Secrets)

- `AWS_ROLE_TO_ASSUME`: ARN del rol IAM para GitHub OIDC.

### Variables (Actions -> Secrets and variables -> Actions -> Variables)

- `AWS_REGION`
- `V2_ECR_REPOSITORY`
- `V2_ECS_CLUSTER`
- `V2_ECS_SERVICE`
- `V2_ECS_TASK_FAMILY`
- `V2_ECS_CONTAINER_NAME`
- `V2_ECS_SUBNETS` (CSV sin espacios, ejemplo: `subnet-aaa,subnet-bbb`)
- `V2_ECS_SECURITY_GROUPS` (CSV sin espacios, ejemplo: `sg-aaa`)
- `V2_FRONTEND_BUCKET`
- `V2_CLOUDFRONT_DISTRIBUTION_ID`

## 3) Flujo automatico resultante

### Backend

- Trigger: push a `main` con cambios en backend V2, packages V2 o migraciones.
- Acciones:
  1. Build imagen Docker backend.
  2. Push a ECR con tag `GITHUB_SHA`.
  3. Registrar nueva revision de ECS task definition.
  4. Ejecutar migraciones (`npm run db:migrate -- --apply`) como task one-off.
  5. Actualizar ECS service.
  6. Esperar estabilidad (`services-stable`).

### Frontends

- Trigger: push a `main` con cambios en frontends V2 o shared UI.
- Acciones:
  1. Build customer.
  2. Build admin con `--base-href /administrator/`.
  3. Sync a S3:
     - Customer -> raiz `/`
     - Admin -> `/administrator/`
  4. Invalidar CloudFront.

## 4) Operacion y rollback

- Rollback backend: redeploy de una revision anterior de task definition ECS.
- Rollback frontend: restaurar version anterior en S3 y crear invalidacion.
- Si una migracion falla, el workflow de backend se detiene antes de actualizar el service.

## 5) Validaciones recomendadas

- Health API: `/api/v2/ready`.
- Smoke test funcional de login admin y customer.
- Verificar que `V2_DEMO_MODE=false` en produccion.
- Revisar logs de ECS y metricas/alarmas antes de considerar el release terminado.
