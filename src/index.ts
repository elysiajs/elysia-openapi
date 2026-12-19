import { Elysia } from 'elysia'

import { SwaggerUIRender } from './swagger'
import { ScalarRender } from './scalar'
import { RapiDocRender, checkRapiDocAttributes } from './rapidoc'

import { toOpenAPISchema } from './openapi'

import type { ApiReferenceConfiguration } from '@scalar/types'
import type { ElysiaOpenAPIConfig, OpenAPIVersion } from './types'

type OpenAPIDocument = {
	openapi: OpenAPIVersion
	[key: string]: unknown
}

const DEFAULT_OPENAPI_VERSION: OpenAPIVersion = '3.1.2'

const normalizeOpenAPIVersion = (version: string): OpenAPIVersion => {
	if (/^3\.(0|1)\.\d+$/.test(version)) return version as OpenAPIVersion

	console.warn(
		`[@elysiajs/openapi] Invalid openapiVersion "${version}". Falling back to ${DEFAULT_OPENAPI_VERSION}.`
	)
	return DEFAULT_OPENAPI_VERSION
}

function isCloudflareWorker() {
	try {
		// Check for the presence of caches.default, which is a global in Workers
		if (
			// @ts-ignore
			typeof caches !== 'undefined' &&
			// @ts-ignore
			typeof caches.default !== 'undefined'
		)
			return true

		// @ts-ignore
		if (typeof WebSocketPair !== 'undefined') {
			return true
		}
	} catch (e) {
		// If accessing these globals throws an error, it's likely not a Worker
		return false
	}

	return false
}

/**
 * Plugin for [elysia](https://github.com/elysiajs/elysia) that auto-generate OpenAPI documentation page.
 *
 * @see https://github.com/elysiajs/elysia-swagger
 */
export const openapi = <
	const Enabled extends boolean = true,
	const Path extends string = '/openapi'
>({
	enabled = true as Enabled,
	path = '/openapi' as Path,
	provider = 'scalar',
	specPath = `${path}/json`,
	openapiVersion = DEFAULT_OPENAPI_VERSION,
	documentation = {},
	exclude,
	swagger,
	scalar,
	rapidoc,
	references,
	mapJsonSchema,
	embedSpec
}: ElysiaOpenAPIConfig<Enabled, Path> = {}) => {
	if (!enabled) return new Elysia({ name: '@elysiajs/openapi' })

	const info = {
		title: 'Elysia Documentation',
		description: 'Development documentation',
		version: '0.0.0',
		...documentation.info
	}

	const relativePath = specPath.startsWith('/') ? specPath.slice(1) : specPath

	// RapiDoc resolves spec-url against the page's URL, so it gets the spec's
	// path relative to the page. Both routes are registered by this plugin,
	// so they share whatever comes in front of them: an Elysia prefix the
	// plugin is mounted under, or a path prefix a proxy adds. The relative
	// path is computed from the routes as declared, then, and the request
	// only tells whether the page was asked for with a trailing slash
	// (/openapi/ reads ./json). Elysia registers a route without a leading
	// "/" at the root (docs/spec.json is /docs/spec.json)
	const routeSegments = (route: string) =>
		(route.startsWith('/') ? route : `/${route}`).split('/').slice(1)
	const pageRoute = routeSegments(path)
	const specRoute = routeSegments(specPath)
	const rapidocSpecUrl = (requestedPath: string) => {
		const trailingSlash =
			requestedPath.endsWith('/') && pageRoute.at(-1) !== ''
		const folder = trailingSlash ? pageRoute : pageRoute.slice(0, -1)
		let shared = 0
		while (
			shared < folder.length &&
			shared < specRoute.length - 1 &&
			folder[shared] === specRoute[shared]
		)
			shared++

		const rest = specRoute.slice(shared).join('/')
		return shared < folder.length
			? '../'.repeat(folder.length - shared) + rest
			: `./${rest}`
	}

	// The page is rendered per request: an invalid attribute fails here
	if (provider === 'rapidoc') checkRapiDocAttributes(rapidoc?.attributes)

	const effectiveOpenAPIVersion = normalizeOpenAPIVersion(openapiVersion)

	let totalRoutes = 0
	let cachedSchema: OpenAPIDocument | undefined

	const toFullSchema = ({
		paths,
		components: { schemas }
	}: ReturnType<typeof toOpenAPISchema>): OpenAPIDocument => {
		return (cachedSchema = {
			...documentation,
			openapi: effectiveOpenAPIVersion,
			tags: !exclude?.tags
				? documentation.tags
				: documentation.tags?.filter(
						(tag) => !exclude.tags?.includes(tag.name)
					),
			info: {
				title: 'Elysia Documentation',
				description: 'Development documentation',
				version: '0.0.0',
				...documentation.info
			},
			paths: {
				...paths,
				...documentation.paths
			},
			components: {
				...documentation.components,
				schemas: {
					...schemas,
					...(documentation.components?.schemas as any)
				}
			}
		})
	}

	const app = new Elysia({ name: '@elysiajs/openapi' })

	app.use((app) => {
		if (provider === null) return app

		const embeddedSpec = () =>
			embedSpec
				? JSON.stringify(
						totalRoutes === app.routes.length
							? cachedSchema
							: toFullSchema(
									toOpenAPISchema(
										app,
										exclude,
										references,
										mapJsonSchema,
										effectiveOpenAPIVersion
									)
								)
					)
				: undefined

		const page = ({ request }: { request?: Request } = {}) =>
			new Response(
				provider === 'rapidoc'
					? RapiDocRender(
							info,
							{
								...rapidoc,
								specUrl: rapidocSpecUrl(
									request
										? new URL(request.url).pathname
										: path
								)
							},
							embeddedSpec()
						)
					: provider === 'swagger-ui'
					? SwaggerUIRender(info, {
							url: relativePath,
							dom_id: '#swagger-ui',
							version: 'latest',
							autoDarkMode: true,
							...swagger
						})
					: ScalarRender(
							info,
							{
								url: relativePath,
								version: 'latest',
								cdn: `https://cdn.jsdelivr.net/npm/@scalar/api-reference@${scalar?.version ?? 'latest'}/dist/browser/standalone.min.js`,
								...(scalar as ApiReferenceConfiguration),
								_integration: 'elysiajs'
							},
							embeddedSpec()
						),
				{
					headers: {
						'content-type': 'text/html; charset=utf8'
					}
				}
			)

		return app.get(
			path,
			// RapiDoc's page depends on the address it was requested at
			embedSpec || isCloudflareWorker() || provider === 'rapidoc'
				? page
				: page(),
			{
				detail: {
					hide: true
				}
			}
		)
	}).get(
		specPath,
		function openAPISchema(): OpenAPIDocument {
			if (totalRoutes === app.routes.length && cachedSchema)
				return cachedSchema

			totalRoutes = app.routes.length

			return toFullSchema(
				toOpenAPISchema(
					app,
					exclude,
					references,
					mapJsonSchema,
					effectiveOpenAPIVersion
				)
			)
		},
		{
			error({ error }) {
				console.log('[@elysiajs/openapi] error at specPath')
				console.warn(error)
			},
			detail: {
				hide: true
			}
		}
	)

	return app
}

export { fromTypes } from './gen'
export { toOpenAPISchema, withHeaders } from './openapi'
export type { ElysiaOpenAPIConfig, OpenAPIVersion }

export default openapi
