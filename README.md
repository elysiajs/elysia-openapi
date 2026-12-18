# @elysia/openapi

[Elysia](https://github.com/elysiajs/elysia) plugin to add OpenAPI documentation.

## Installation

```bash
bun add @elysia/openapi
```

## Example

```typescript
import { Elysia, t } from 'elysia'
import { openapi } from '@elysia/openapi'

const app = new Elysia()
	.use(openapi())
	.get('/', () => 'hi', {
		response: t.String({ description: 'sample description' })
	})
	.post(
		'/json/:id',
		({ body, params: { id }, query: { name } }) => ({
			...body,
			id,
			name
		}),
		{
			params: t.Object({
				id: t.String()
			}),
			query: t.Object({
				name: t.String()
			}),
			body: t.Object({
				username: t.String(),
				password: t.String()
			}),
			response: t.Object(
				{
					username: t.String(),
					password: t.String(),
					id: t.String(),
					name: t.String()
				},
				{ description: 'sample description' }
			)
		}
	)
	.listen(3000)
```

Then go to `http://localhost:3000/openapi`.

# config

## enabled

@default true
Enable/Disable the plugin

## openapiVersion

@default '3.1.2'

OpenAPI document version to emit. Supports OpenAPI `3.0.x` and `3.1.x`.

## documentation

OpenAPI documentation information

@see https://spec.openapis.org/oas/latest.html

## exclude

Configuration to exclude paths or methods from documentation

## exclude.methods

List of methods to exclude from documentation

## exclude.paths

List of paths to exclude from documentation

## exclude.staticFile

@default true

Exclude static file routes from documentation

## exclude.tags

List of tags to exclude from documentation

## path

@default '/openapi'

The endpoint to expose OpenAPI documentation frontend

## provider

@default 'scalar'

OpenAPI documentation frontend between:

- [Scalar](https://github.com/scalar/scalar)
- [SwaggerUI](https://github.com/swagger-api/swagger-ui)
- [RapiDoc](https://github.com/rapi-doc/RapiDoc)
- null: disable frontend

## rapidoc

RapiDoc config: `version` (default `'15'`), `cdn`, `customCss`, and `attributes` for the `<rapi-doc>` element, named as in the [RapiDoc reference](https://rapidocui.com/docs/rapidoc/reference/)

`spec-url` is set from `specPath`, relative to the page. To use another address, for example the public one behind a proxy, set it in `attributes`. `embedSpec` works too: the spec is written into the page, and relative server URLs still resolve against `spec-url`.

```typescript
openapi({
	provider: 'rapidoc',
	rapidoc: {
		attributes: {
			'color-scheme': 'system',
			// Answer Try requests in the browser, from the spec's examples
			'mock-server': true,
			// Show the Export MCP Server button
			mcp: true
		}
	}
})
```

## references

Additional OpenAPI reference for each endpoint

## scalar

Scalar configuration, refers to [Scalar config](https://github.com/scalar/scalar/blob/main/documentation/configuration.md)

## specPath

@default '/${path}/json'

The endpoint to expose OpenAPI specification in JSON format

## swagger

Swagger config, refers to [Swagger config](https://swagger.io/docs/open-source-tools/swagger-ui/usage/configuration/)

See [documentation](https://elysiajs.com/plugins/openapi.html) for more details.
