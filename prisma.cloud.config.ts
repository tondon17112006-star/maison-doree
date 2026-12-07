import { defineConfig } from 'prisma/config';
import { loadCloudConfiguration } from './database/cloud-config.ts';

const cloud = loadCloudConfiguration();
export default defineConfig({ schema:'database/schema.prisma', migrations:{path:'database/migrations'}, datasource:{url:cloud.url} });
