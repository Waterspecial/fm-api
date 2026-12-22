import { ApiResponse } from '@nestjs/swagger';
import { errorResponseSchema, schemaRef } from './openapi.js';

/** An error response in the shared ErrorResponse shape. */
export const ApiError = (status: number, description: string) =>
  ApiResponse({ status, description, schema: schemaRef(errorResponseSchema) });
