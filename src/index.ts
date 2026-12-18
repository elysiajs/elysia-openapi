import { Elysia } from 'elysia'

import { SwaggerUIRender } from './swagger'
import { ScalarRender } from './scalar'
import { RapiDocRender } from './rapidoc'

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

	// RapiDoc resolves spec-url, and the server URLs of an embedded spec,
	// against the page's URL: a path relative to the page's folder works at
	// any depth (/v2/openapi reads openapi/json) and behind a path prefix
	const pageFolder = path.slice(0, path.lastIndexOf('/') + 1)
	const fromPage = (absolutePath: string) =>
		absolutePath.startsWith(pageFolder)
			? absolutePath.slice(pageFolder.length) || './'
			: absolutePath
	const rapidocSpecUrl = specPath.startsWith('/')
		? fromPage(specPath)
		: specPath

	// A relative server URL is relative to the spec's address (OpenAPI).
	// RapiDoc has no address for an embedded spec and would resolve it
	// against the page, so it gets the URL the spec's address gives it
	const rapidocServers = (spec: OpenAPIDocument): OpenAPIDocument =>
		Array.isArray(spec?.servers) && specPath.startsWith('/')
			? {
					...spec,
					servers: spec.servers.map((server) => {
						if (
							typeof server?.url !== 'string' ||
							!server.url ||
							/^([a-z][a-z\d+.-]*:|\/|\{)/i.test(server.url)
						)
							return server

						const { pathname, search, hash } = new URL(
							server.url,
							`http://host${specPath}`
						)
						// URL() encodes the braces of server variables
						const resolved = `${pathname}${search}${hash}`
							.replace(/%7B/gi, '{')
							.replace(/%7D/gi, '}')

						return { ...server, url: fromPage(resolved) }
					})
				}
			: spec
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

		const embeddedSpec = (
			prepare: (spec: OpenAPIDocument) => OpenAPIDocument = (spec) =>
				spec
		) =>
			embedSpec
				? JSON.stringify(
						prepare(
							totalRoutes === app.routes.length
								? cachedSchema!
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
					)
				: undefined

		const page = () =>
			new Response(
				provider === 'rapidoc'
					? RapiDocRender(
							info,
							{ ...rapidoc, specUrl: rapidocSpecUrl },
							embeddedSpec(rapidocServers)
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
			embedSpec || isCloudflareWorker() ? page : page(),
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
