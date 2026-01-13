import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import dotenv from 'dotenv'

dotenv.config()

const prisma = new PrismaClient()

async function main() {
  const adminNip = 'admin'
  const password = await bcrypt.hash('admin123', 10)

  const admin = await prisma.user.upsert({
    where: { nip: adminNip },
    update: {},
    create: {
      nip: adminNip,
      name: 'Administrator',
      password: password,
      role: 'ADMIN',
    },
  })

  console.log({ admin })

  // Dummy Employee
  const employeeNip = '12345678'
  const employeePassword = await bcrypt.hash('12345678', 10)
  
  const employee = await prisma.user.upsert({
    where: { nip: employeeNip },
    update: {},
    create: {
      nip: employeeNip,
      name: 'Budi Santoso',
      password: employeePassword,
      role: 'EMPLOYEE',
    },
  })
  
  console.log({ employee })

  // System Config
  const config = await prisma.systemConfig.upsert({
    where: { id: "config" },
    update: {},
    create: {
      id: "config",
      officeLat: -6.7053,
      officeLng: 111.3414,
      officeRadius: 100,
      workStartTime: "07:00",
      workEndTime: "16:00"
    }
  })
  console.log({ config })
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })
