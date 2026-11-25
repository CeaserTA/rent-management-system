import { defineConfig } from 'prisma/config';
export default defineConfig({schema:'prisma/schema.prisma',migrations:{path:'prisma/migrations'},datasource:{url:process.env.MIGRATION_DATABASE_URL??process.env.DATABASE_URL??'postgresql://unconfigured@127.0.0.1:55437/rental_dev'}});
