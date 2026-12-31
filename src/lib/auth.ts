import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { APP_CONFIG } from "@/config/app";
import { isAtLeastMinimumAge, toUTCDateOnly } from "@/lib/age";
import { prisma } from "@/lib/prisma";

export const auth = betterAuth({
  appName: APP_CONFIG.name,
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "USER",
        input: false,
      },
      dateOfBirth: {
        type: "date",
        required: true,
        input: true,
      },
      countryCode: {
        type: "string",
        required: false,
        defaultValue: APP_CONFIG.defaultCountryCode,
        input: false,
      },
    },
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    modelName: "rateLimit",
    window: 60,
    max: 30,
    customRules: {
      "/sign-in/email": {
        window: 60,
        max: 5,
      },
      "/sign-up/email": {
        window: 60,
        max: 5,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const rawDob = (user as Record<string, unknown>).dateOfBirth;
          if (typeof rawDob !== "string" && !(rawDob instanceof Date)) {
            throw new APIError("BAD_REQUEST", {
              message: "A valid date of birth is required.",
            });
          }

          if (!isAtLeastMinimumAge(rawDob, APP_CONFIG.minimumAgeYears)) {
            throw new APIError("BAD_REQUEST", {
              message: `You must be at least ${APP_CONFIG.minimumAgeYears} years old to create an account.`,
            });
          }

          const normalizedDob = toUTCDateOnly(rawDob);
          if (!normalizedDob) {
            throw new APIError("BAD_REQUEST", {
              message: "A valid date of birth is required.",
            });
          }

          return {
            data: {
              ...user,
              dateOfBirth: normalizedDob,
              role: "USER",
              countryCode: APP_CONFIG.defaultCountryCode,
            },
          };
        },
      },
    },
  },
  plugins: [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
