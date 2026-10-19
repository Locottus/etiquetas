FROM node:24-alpine3.23

RUN apk add --no-cache openssl

WORKDIR /workspace

COPY packages/shared-contracts ./packages/shared-contracts
COPY packages/provider-sdk ./packages/provider-sdk
COPY infrastructure/db ./infrastructure/db
COPY apps/backend-v2/package.json apps/backend-v2/package-lock.json ./apps/backend-v2/

WORKDIR /workspace/apps/backend-v2
RUN npm ci --omit=dev --install-links

COPY apps/backend-v2 ./
# Runtime queries go through the pg driver adapter; this URL is only needed to satisfy schema parsing.
RUN PRISMA_INTROSPECTION_URL=postgresql://unused@localhost/unused npx prisma generate

ENV NODE_ENV=production
EXPOSE 5000
CMD ["npm", "start"]