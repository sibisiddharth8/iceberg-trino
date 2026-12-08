import type { RequestHandler } from "express";
import type { z } from "zod";
import { AppError } from "../errors/AppError.js";

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const field = issue.path.length > 0 ? issue.path.join(".") : "input";
      return `${field}: ${issue.message}`;
    })
    .join("; ");
}

export const validateQuery = (schema: z.ZodType): RequestHandler => {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);

    if (!result.success) {
      return next(
        new AppError(400, formatZodIssues(result.error), "VALIDATION_ERROR")
      );
    }

    res.locals.validatedQuery = result.data;
    next();
  };
};

export const validateParams = (schema: z.ZodType): RequestHandler => {
  return (req, res, next) => {
    const result = schema.safeParse(req.params);

    if (!result.success) {
      return next(
        new AppError(400, formatZodIssues(result.error), "VALIDATION_ERROR")
      );
    }

    res.locals.validatedParams = result.data;
    next();
  };
};

export const validateBody = (schema: z.ZodType): RequestHandler => {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});

    if (!result.success) {
      return next(
        new AppError(400, formatZodIssues(result.error), "VALIDATION_ERROR")
      );
    }

    res.locals.validatedBody = result.data;
    next();
  };
};