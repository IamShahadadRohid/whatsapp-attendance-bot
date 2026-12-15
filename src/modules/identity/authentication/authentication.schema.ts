import { z } from "zod";

const passwordSchema = z.string().min(1).max(128);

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

export const platformLoginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const organizationLoginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const employeeLoginSchema = z.object({
  phoneNumber: phoneNumberSchema,
  password: passwordSchema,
});

export type PlatformLoginRequest = z.infer<
  typeof platformLoginSchema
>;

export type OrganizationLoginRequest = z.infer<
  typeof organizationLoginSchema
>;

export type EmployeeLoginRequest = z.infer<
  typeof employeeLoginSchema
>;
