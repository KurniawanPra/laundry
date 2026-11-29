import { prisma } from '@/lib/prisma';

/**
 * Returns a Prisma client instance scoped strictly to a specific tenantId.
 * Queries on tenant-owned models automatically enforce `where: { tenantId }`
 * and data creations automatically populate `tenantId`.
 */
export function getTenantPrisma(tenantId: number) {
  return prisma.$extends({
    query: {
      customer: {
        async findMany({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async findFirst({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async findUnique({ args }) {
          return prisma.customer.findFirst({
            where: { ...args.where, tenantId },
          });
        },
        async count({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async create({ args, query }) {
          Object.assign(args.data, { tenantId });
          return query(args);
        },
        async update({ args, query }) {
          const exists = await prisma.customer.findFirst({
            where: { ...args.where, tenantId },
            select: { id: true },
          });
          if (!exists) {
            throw new Error('Data pelanggan tidak ditemukan atau bukan milik tenant Anda.');
          }
          return query(args);
        },
        async delete({ args, query }) {
          const exists = await prisma.customer.findFirst({
            where: { ...args.where, tenantId },
            select: { id: true },
          });
          if (!exists) {
            throw new Error('Data pelanggan tidak ditemukan atau bukan milik tenant Anda.');
          }
          return query(args);
        },
      },
      order: {
        async findMany({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async findFirst({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async findUnique({ args }) {
          return prisma.order.findFirst({
            where: { ...args.where, tenantId },
            include: args.include,
          });
        },
        async count({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async create({ args, query }) {
          Object.assign(args.data, { tenantId });
          return query(args);
        },
        async update({ args, query }) {
          const exists = await prisma.order.findFirst({
            where: { ...args.where, tenantId },
            select: { id: true },
          });
          if (!exists) {
            throw new Error('Data order tidak ditemukan atau bukan milik tenant Anda.');
          }
          return query(args);
        },
        async delete({ args, query }) {
          const exists = await prisma.order.findFirst({
            where: { ...args.where, tenantId },
            select: { id: true },
          });
          if (!exists) {
            throw new Error('Data order tidak ditemukan atau bukan milik tenant Anda.');
          }
          return query(args);
        },
      },
      service: {
        async findMany({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async findFirst({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async findUnique({ args }) {
          return prisma.service.findFirst({
            where: { ...args.where, tenantId },
            include: args.include,
          });
        },
        async create({ args, query }) {
          Object.assign(args.data, { tenantId });
          return query(args);
        },
        async update({ args, query }) {
          const exists = await prisma.service.findFirst({
            where: { ...args.where, tenantId },
            select: { id: true },
          });
          if (!exists) {
            throw new Error('Data layanan tidak ditemukan atau bukan milik tenant Anda.');
          }
          return query(args);
        },
      },
      store: {
        async findMany({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async findFirst({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async findUnique({ args }) {
          return prisma.store.findFirst({
            where: { ...args.where, tenantId },
            include: args.include,
          });
        },
        async create({ args, query }) {
          Object.assign(args.data, { tenantId });
          return query(args);
        },
        async update({ args, query }) {
          const exists = await prisma.store.findFirst({
            where: { ...args.where, tenantId },
            select: { id: true },
          });
          if (!exists) {
            throw new Error('Data toko tidak ditemukan atau bukan milik tenant Anda.');
          }
          return query(args);
        },
      },
      laundrySpeed: {
        async findMany({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async findFirst({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async create({ args, query }) {
          Object.assign(args.data, { tenantId });
          return query(args);
        },
      },
      cashClosure: {
        async findMany({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async findFirst({ args, query }) {
          args.where = { ...args.where, tenantId };
          return query(args);
        },
        async create({ args, query }) {
          Object.assign(args.data, { tenantId });
          return query(args);
        },
      },
    },
  });
}

export type ScopedPrismaClient = ReturnType<typeof getTenantPrisma>;
