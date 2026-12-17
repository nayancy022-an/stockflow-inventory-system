import bcrypt from 'bcryptjs';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { PrismaClient } from '@prisma/client';
import { registerSchema } from '../src/modules/auth/auth.schema';

const prisma = new PrismaClient();

function readHiddenPassword(prompt: string): Promise<string> {
  if (!stdin.isTTY) {
    return Promise.reject(new Error('Administrator bootstrap requires an interactive terminal'));
  }

  return new Promise((resolve, reject) => {
    let password = '';
    const wasRaw = stdin.isRaw;
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();

    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(wasRaw ?? false);
      stdout.write('\n');
    };

    const onData = (key: string) => {
      if (key === '\u0003') {
        cleanup();
        reject(new Error('Administrator bootstrap cancelled'));
      } else if (key === '\r' || key === '\n') {
        cleanup();
        resolve(password);
      } else if (key === '\u007f' || key === '\b') {
        password = password.slice(0, -1);
      } else if (key >= ' ') {
        password += key;
      }
    };

    stdin.on('data', onData);
  });
}

async function main() {
  const prompt = createInterface({ input: stdin, output: stdout });
  const name = await prompt.question('Administrator name: ');
  const email = await prompt.question('Administrator email: ');
  prompt.close();

  const password = await readHiddenPassword('Administrator password (8-100 characters): ');
  const input = registerSchema.parse({ name, email, password });
  const passwordHash = await bcrypt.hash(input.password, 12);

  const administrator = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(17490311)`;
    const existing = await tx.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true } });
    if (existing) throw new Error('An administrator already exists; bootstrap was not performed');

    return tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: 'ADMIN',
      },
      select: { id: true, name: true, email: true },
    });
  });

  console.log(`Administrator created: ${administrator.email}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Administrator bootstrap failed');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
