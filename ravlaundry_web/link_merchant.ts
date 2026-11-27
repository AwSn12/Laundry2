import "dotenv/config";
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const merchant = await prisma.user.findUnique({ where: { email: "merchant@laundryku.com" } });
  if (!merchant) { console.log("Merchant user not found"); return; }
  console.log("Merchant user id:", merchant.id_user);

  const mitra = await (prisma as any).mitraLaundry.findFirst({ where: { id_user: null } });
  if (!mitra) { console.log("No unlinked mitra found"); return; }
  console.log("Found unlinked mitra:", mitra.nama_laundry, "id:", mitra.id);

  await (prisma as any).mitraLaundry.update({
    where: { id: mitra.id },
    data: { id_user: merchant.id_user },
  });
  console.log("✅ Linked! merchant id_user=" + merchant.id_user + " -> mitra id=" + mitra.id);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
