
import { z } from "zod";

const loginPasswordSchema = z.string().min(1).max(128);

const newPasswordSchema = z.string().min(8).max(128);

const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());

const phoneNumberSchema = z
  .string()
  .trim()
  .regex(
    /^\+[1-9]\d{7,14}$/,
    "Enter a valid international phone number.",
  );

export const platformLoginSchema = z
  .object({
    email: emailSchema,
    password: loginPasswordSchema,
  })
  .strict();

export const organizationLoginSchema = z
  .object({
    email: emailSchema,
    password: loginPasswordSchema,
  })
  .strict();

export const employeeLoginSchema = z
  .object({
    phoneNumber: phoneNumberSchema,
    password: loginPasswordSchema,
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: loginPasswordSchema,
    newPassword: newPasswordSchema,
  })
  .strict()
  .refine(
    (value) => value.currentPassword !== value.newPassword,
    {
      message: "The new password must be different.",
      path: ["newPassword"],
    },
  );

export type PlatformLoginRequest = z.infer<
  typeof platformLoginSchema
>;

export type OrganizationLoginRequest = z.infer<
  typeof organizationLoginSchema
>;

export type EmployeeLoginRequest = z.infer<
  typeof employeeLoginSchema
>;

export type ChangePasswordRequest = z.infer<
  typeof changePasswordSchema
>;
