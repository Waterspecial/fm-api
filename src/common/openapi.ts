import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  type OpenAPIObject,
  type ReferenceObject,
  type SchemaObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { z } from 'zod';

/** Zod schemas that appear in openapi.json, each under a name like "SignupRequest". */
export const apiSchemas = z.registry<{ id: string }>();

/** The 400, 401 and 409 body. `errors` is only there for a 400 from validation. */
export const errorResponseSchema = z
  .object({
    statusCode: z.int(),
    message: z.string(),
    error: z.string(),
    errors: z
      .array(z.object({ field: z.string(), message: z.string() }))
      .optional(),
  })
  .register(apiSchemas, { id: 'ErrorResponse' });

/** A `$ref` to a registered schema, for @ApiBody and @ApiResponse. */
export function schemaRef(schema: z.ZodType): ReferenceObject {
  const meta = apiSchemas.get(schema);
  if (!meta) {
    throw new Error('Schema is not registered in apiSchemas');
  }
  return { $ref: `#/components/schemas/${meta.id}` };
}

/** Every registered schema as OpenAPI components, sorted by name so the file is stable. */
export function zodComponents(): Record<string, SchemaObject> {
  // 'output' keeps the email format; the input side of a z.pipe() is a plain string.
  const { schemas } = z.toJSONSchema(apiSchemas, {
    io: 'output',
    uri: (id) => `#/components/schemas/${id}`,
  });

  return Object.fromEntries(
    Object.keys(schemas)
      .sort()
      .map((name) => {
        // $schema and $id are JSON Schema headers that don't belong inside an OpenAPI component.
        const { $schema: _s, $id: _i, ...schema } = schemas[name];
        return [name, schema as SchemaObject];
      }),
  );
}

/** The OpenAPI document for the API. Used by /docs and by `npm run openapi`. */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('fm-api')
    .setDescription('FPL companion API')
    .setVersion('0.1.0')
    .setOpenAPIVersion('3.1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ...zodComponents() },
  };
  // Every route is rate limited (src/rate-limit).
  for (const path of Object.values(document.paths)) {
    for (const operation of Object.values(path)) {
      (operation as { responses: Record<string, unknown> }).responses['429'] = {
        description: 'Too many requests; see Retry-After',
        content: {
          'application/json': { schema: schemaRef(errorResponseSchema) },
        },
      };
    }
  }
  return document;
}
