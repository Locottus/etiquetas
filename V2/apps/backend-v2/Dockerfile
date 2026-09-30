FROM node:24-alpine3.23

WORKDIR /workspace

COPY packages/shared-contracts ./packages/shared-contracts
COPY packages/provider-sdk ./packages/provider-sdk
COPY apps/backend-v2/package.json apps/backend-v2/package-lock.json ./apps/backend-v2/

WORKDIR /workspace/apps/backend-v2
RUN npm ci --omit=dev

COPY apps/backend-v2 ./

ENV NODE_ENV=production
EXPOSE 5000
CMD ["npm", "start"]