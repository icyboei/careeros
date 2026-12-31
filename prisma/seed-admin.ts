import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { APP_CONFIG } from "../src/config/app";
import { isAtLeastMinimumAge, toUTCDateOnly } from "../src/lib/age";
import { prisma } from "../src/lib/prisma";

const adminInputSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  dateOfBirth: z.string().trim().refine(
    (value) => isAtLeastMinimumAge(value, APP_CONFIG.minimumAgeYears),
    `Date of birth must be YYYY-MM-DD and at least ${APP_CONFIG.minimumAgeYears} years old.`,
  ),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be 128 characters or fewer."),
});

async function promptHidden(promptText: string): Promise<string> {
  if (!input.isTTY) {
    const rl = createInterface({ input, output });
    try {
      return await rl.question(promptText);
    } finally {
      rl.close();
    }
  }

  return new Promise((resolve) => {
    output.write(promptText);
    let value = "";
    const wasRaw = input.isRaw;
    input.setRawMode(true);
    input.resume();

    const onData = (charBuffer: Buffer) => {
      const char = charBuffer.toString("utf8");
      if (char === "\r" || char === "\n" || char === "\u0004") {
        input.setRawMode(wasRaw);
        input.pause();
        input.removeListener("data", onData);
        output.write("\n");
        resolve(value);
        return;
      }
      if (char === "\u0003") {
        input.setRawMode(wasRaw);
        output.write("\n");
        process.exit(1);
      }
      if (char === "\u007f" || char === "\b") {
        value = value.slice(0, -1);
        return;
      }
      value += char;
    };

    input.on("data", onData);
  });
}

async function main() {
  const rl = createInterface({ input, output });
  try {
    output.write(`\n${APP_CONFIG.name} — Create First Admin User\n`);
    output.write("-----------------------------------------\n");

    const name = await rl.question("Admin full name: ");
    const email = await rl.question("Admin email: ");
    const dateOfBirth = await rl.question("Date of birth (YYYY-MM-DD): ");
    rl.close();

    const password = await promptHidden("Password (min 8 chars): ");
    const confirmPassword = await promptHidden("Confirm password: ");

    if (password !== confirmPassword) {
      throw new Error("Passwords do not match.");
    }

    const parsed = adminInputSchema.safeParse({
      name,
      email,
      dateOfBirth,
      password,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      throw new Error(firstIssue?.message ?? "Invalid input.");
    }

    const dobDate = toUTCDateOnly(parsed.data.dateOfBirth);
    if (!dobDate) {
      throw new Error("Invalid date of birth.");
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { id: true, role: true },
    });

    if (existingUser) {
      throw new Error(
        `A user with email ${parsed.data.email} already exists (role: ${existingUser.role}).`,
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: parsed.data.name,
          email: parsed.data.email,
          emailVerified: true,
          role: "ADMIN",
          dateOfBirth: dobDate,
          countryCode: APP_CONFIG.defaultCountryCode,
        },
      });

      await tx.account.create({
        data: {
          accountId: user.id,
          providerId: "credential",
          userId: user.id,
          password: passwordHash,
        },
      });

      return user;
    });

    output.write(`\nAdmin created successfully: ${created.email} (id: ${created.id})\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Failed to seed admin.";
  console.error(`\nError: ${message}`);
  process.exit(1);
});
