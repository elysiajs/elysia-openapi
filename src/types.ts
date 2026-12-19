import type { TSchema } from 'elysia'
import type { OpenAPIV3, OpenAPIV3_1 } from 'openapi-types'
import type { ApiReferenceConfiguration } from '@scalar/types'
import type { SwaggerUIOptions } from './swagger/types'

export type OpenAPIProvider = 'scalar' | 'swagger-ui' | 'rapidoc' | null
export type OpenAPIVersion = `3.0.${number}` | `3.1.${number}`

type MaybeArray<T> = T | T[]
type OpenAPIDocumentation =
	| Omit<
			Partial<OpenAPIV3.Document>,
			| 'x-express-openapi-additional-middleware'
			| 'x-express-openapi-validation-strict'
	  >
	| Omit<
			Partial<OpenAPIV3_1.Document>,
			| 'x-express-openapi-additional-middleware'
			| 'x-express-openapi-validation-strict'
	  >

export type MapJsonSchema = { [vendor: string]: Function } & {
	[vendor in  // schema['~standard'].vendor
		| 'zod'
		| 'effect'
		| 'valibot'
		| 'arktype'
		| 'typemap'
		| 'yup'
		| 'joi']?: Function
}

export type AdditionalReference = {
	[path in string]: {
		[method in string]: {
			params: TSchema
			query: TSchema
			headers: TSchema
			body: TSchema
			response: { [status in number]: TSchema }
		}
	}
}

export type AdditionalReferences = MaybeArray<
	AdditionalReference | undefined | (() => AdditionalReference | undefined)
>

export interface ElysiaOpenAPIConfig<
	Enabled extends boolean = true,
	Path extends string = '/swagger'
> {
	/**
	 * @default true
	 */
	enabled?: Enabled

	/**
	 * OpenAPI document version to emit
	 *
	 * @default '3.1.2'
	 */
	openapiVersion?: OpenAPIVersion

	/**
	 * OpenAPI config
	 *
	 * @see https://spec.openapis.org/oas/latest.html
	 */
	documentation?: OpenAPIDocumentation

	exclude?: {
		/**
		 * Exclude methods from OpenAPI
		 */
		methods?: string[]

		/**
		 * Paths to exclude from OpenAPI endpoint
		 *
		 * @default []
		 */
		paths?: string | RegExp | (string | RegExp)[]

		/**
		 * Determine if OpenAPI should exclude static files.
		 *
		 * @default true
		 */
		staticFile?: boolean

		/**
		 * Exclude tags from OpenAPI
		 */
		tags?: string[]
	}

	/**
	 * The endpoint to expose OpenAPI Documentation
	 *
	 * @default '/openapi'
	 */
	path?: Path

	/**
	 * Choose your provider, Scalar, Swagger UI or RapiDoc
	 *
	 * @default 'scalar'
	 * @see https://github.com/scalar/scalar
	 * @see https://github.com/swagger-api/swagger-ui
	 * @see https://github.com/rapi-doc/RapiDoc
	 */
	provider?: OpenAPIProvider

	/**
	 * Additional reference for each endpoint
	 */
	references?: AdditionalReferences

	/**
	 * Embed OpenAPI schema to provider body if possible
	 *
	 * This is highly discouraged, unless you really have to inline OpenAPI schema
	 *
	 * @default false
	 */
	embedSpec?: boolean

	/**
	 * Mapping function from Standard schema to OpenAPI schema
	 *
	 * @example
	 * ```ts
	 * import { openapi } from '@elysiajs/openapi'
	 * import { toJsonSchema } from '@valibot/to-json-schema'
	 *
	 * openapi({
	 * 	mapJsonSchema: {
	 * 	  valibot: toJsonSchema
	 *   }
	 * })
	 */
	mapJsonSchema?: MapJsonSchema

	/**
	 * Scalar configuration to customize scalar
	 *'
	 * @see https://github.com/scalar/scalar/blob/main/documentation/configuration.md
	 */
	scalar?: ApiReferenceConfiguration & {
		/**
		 * Version to use for Scalar cdn bundle
		 *
		 * @default 'latest'
		 * @see https://github.com/scalar/scalar
		 */
		version?: string
		/**
		 * Optional override to specifying the path for the Scalar bundle
		 *
		 * Custom URL or path to locally hosted Scalar bundle
		 *
		 * Lease blank to use default jsdeliver.net CDN
		 *
		 * @default ''
		 * @example 'https://unpkg.com/@scalar/api-reference@1.13.10/dist/browser/standalone.js'
		 * @example '/public/standalone.js'
		 * @see https://github.com/scalar/scalar
		 */
		cdn?: string
	}
	/**
	 * RapiDoc configuration
	 *
	 * @see https://rapidocui.com/docs/rapidoc/reference/
	 */
	rapidoc?: {
		/**
		 * Version of RapiDoc to load from the CDN: a major, or an exact version
		 *
		 * @default '15'
		 */
		version?: string

		/**
		 * URL or path of the RapiDoc bundle, to use another CDN or a local copy
		 *
		 * @default 'https://cdn.jsdelivr.net/npm/rapidoc@{version}/dist/rapidoc-min.js'
		 * @example '/public/rapidoc-min.js'
		 */
		cdn?: string

		/**
		 * Attributes of the `<rapi-doc>` element, by their names in the RapiDoc reference
		 *
		 * `spec-url` is set from `specPath`, relative to the page; set it
		 * here to use another address, e.g. the public one behind a proxy.
		 * With `embedSpec`, it is the address relative server URLs resolve
		 * against
		 *
		 * @example
		 * ```ts
		 * {
		 *     'color-scheme': 'system',
		 *     // Answer Try requests in the browser, from the spec's examples
		 *     'mock-server': true,
		 *     // Show the Export MCP Server button
		 *     mcp: true
		 * }
		 * ```
		 * @see https://rapidocui.com/docs/rapidoc/reference/
		 */
		attributes?: Record<string, string | number | boolean | undefined>

		/**
		 * Custom CSS for the page, e.g. RapiDoc's CSS variables
		 */
		customCss?: string
	}

	/**
	 * The endpoint to expose OpenAPI JSON specification
	 *
	 * @default '/${path}/json'
	 */
	specPath?: string

	/**
	 * Options to send to SwaggerUIBundle
	 * Currently, options that are defined as functions such as requestInterceptor
	 * and onComplete are not supported.
	 */
	swagger?: Omit<
		Partial<SwaggerUIOptions>,
		| 'dom_id'
		| 'dom_node'
		| 'spec'
		| 'url'
		| 'urls'
		| 'layout'
		| 'pluginsOptions'
		| 'plugins'
		| 'presets'
		| 'onComplete'
		| 'requestInterceptor'
		| 'responseInterceptor'
		| 'modelPropertyMacro'
		| 'parameterMacro'
	> & {
		/**
		 * Custom Swagger CSS
		 */
		theme?:
			| string
			| {
					light: string
					dark: string
			  }

		/**
		 * Version to use for swagger cdn bundle
		 *
		 * @see unpkg.com/swagger-ui-dist
		 *
		 * @default 4.18.2
		 */
		version?: string

		/**
		 * Using poor man dark mode 😭
		 */
		autoDarkMode?: boolean

		/**
		 * Optional override to specifying the path for the Swagger UI bundle
		 * Custom URL or path to locally hosted Swagger UI bundle
		 */
		cdn?: string
	}
}
