import { Elysia, t } from 'elysia'
import SwaggerParser from '@apidevtools/swagger-parser'
import { openapi } from '../src'

import { describe, expect, it } from 'bun:test'
import { fail } from 'assert'

const req = (path: string) => new Request(`http://localhost${path}`)

// Runs the arguments the RapiDoc page passes to loadSpec(), as the browser
// would: the spec, and its options
const loadSpecArguments = (html: string) => {
	const argumentList = html.match(/\.loadSpec\((.*)\)\n/)?.[1]
	expect(argumentList).toBeDefined()
	return new Function(`return [${argumentList}]`)()
}
const embeddedRapiDocSpec = (html: string) => loadSpecArguments(html)[0]

describe('Swagger', () => {
	it('show Swagger page', async () => {
		const app = new Elysia().use(openapi())

		await app.modules

		const res = await app.handle(req('/openapi'))
		expect(res.status).toBe(200)
	})

	it('returns a valid OpenAPI json config', async () => {
		const app = new Elysia().use(openapi())

		await app.modules

		const res = await app.handle(req('/openapi/json')).then((x) => x.json())
		expect(res.openapi).toBe('3.1.2')
		await SwaggerParser.validate(res).catch((err) => fail(err))
	})

	it('emits OpenAPI 3.0 nullable schemas when configured', async () => {
		const app = new Elysia()
			.use(openapi({ openapiVersion: '3.0.3' }))
			.get('/nullable', () => null, {
				response: t.Union([t.String(), t.Null()])
			})

		await app.modules

		const document = await app
			.handle(req('/openapi/json'))
			.then((response) => response.json())
		const schema =
			document.paths['/nullable'].get.responses['200'].content[
				'text/plain'
			].schema

		expect(document.openapi).toBe('3.0.3')
		expect(schema).toMatchObject({ type: 'string', nullable: true })
		await SwaggerParser.validate(document).catch((error) => fail(error))
	})

	it('use custom Swagger version', async () => {
		const app = new Elysia().use(
			openapi({
				provider: 'swagger-ui',
				swagger: {
					version: '4.5.0'
				}
			})
		)

		await app.modules

		const res = await app.handle(req('/openapi')).then((x) => x.text())
		expect(
			res.includes(
				'https://unpkg.com/swagger-ui-dist@4.5.0/swagger-ui-bundle.js'
			)
		).toBe(true)
	})

	it('follow title and description with Swagger-UI provider', async () => {
		const app = new Elysia().use(
			openapi({
				provider: 'swagger-ui',
				swagger: {
					version: '4.5.0'
				},
				documentation: {
					info: {
						title: 'Elysia Documentation',
						description: 'Herrscher of Human',
						version: '1.0.0'
					}
				}
			})
		)

		await app.modules

		const res = await app.handle(req('/openapi')).then((x) => x.text())

		expect(res.includes('<title>Elysia Documentation</title>')).toBe(true)
		expect(
			res.includes(
				`<meta
        name="description"
        content="Herrscher of Human"
    />`
			)
		).toBe(true)
	})

	it('follow title and description with Scalar provider', async () => {
		const app = new Elysia().use(
			openapi({
				provider: 'scalar',
				scalar: {
					version: '4.5.0'
				},
				documentation: {
					info: {
						title: 'Elysia Documentation',
						description: 'Herrscher of Human',
						version: '1.0.0'
					}
				}
			})
		)

		await app.modules

		const res = await app.handle(req('/openapi')).then((x) => x.text())

		expect(res.includes('<title>Elysia Documentation</title>')).toBe(true)
		expect(
			res.includes(
				`<meta
        name="description"
        content="Herrscher of Human"
    />`
			)
		).toBe(true)
	})

	it('escapes documentation metadata in both HTML providers without changing the JSON spec', async () => {
		const title = '</title><script>alert("title")</script> & API'
		const description = '"><script>alert("description")</script><img src=x onerror=alert(\'alternate\')> & hello'

		for (const provider of ['swagger-ui', 'scalar', 'rapidoc'] as const) {
			const app = new Elysia().use(
				openapi({
					provider,
					documentation: { info: { title, description, version: '1.0.0' } }
				})
			)

			await app.modules

			const html = await app.handle(req('/openapi')).then((x) => x.text())
			const spec = await app.handle(req('/openapi/json')).then((x) => x.json())

			expect(html).toContain(
				'<title>&lt;/title&gt;&lt;script&gt;alert(&quot;title&quot;)&lt;/script&gt; &amp; API</title>'
			)
			expect(html).toContain(
				'content="&quot;&gt;&lt;script&gt;alert(&quot;description&quot;)&lt;/script&gt;&lt;img src=x onerror=alert(&#x27;alternate&#x27;)&gt; &amp; hello"'
			)
			expect(html).not.toContain('<script>alert("title")</script>')
			expect(html).not.toContain('<script>alert("description")</script>')
			expect(html).not.toContain('<img src=x onerror=')
			expect(spec.info.title).toBe(title)
			expect(spec.info.description).toBe(description)
		}
	})

	it('keeps Swagger UI options inside the inline script', async () => {
		const filter = '</script><script>alert("options")</script>'
		const app = new Elysia().use(
			openapi({ provider: 'swagger-ui', swagger: { filter } })
		)

		await app.modules

		const html = await app.handle(req('/openapi')).then((x) => x.text())
		const options = html.match(/SwaggerUIBundle\((.*)\);/)?.[1]

		expect(options).toBeDefined()
		expect(options).not.toContain('</script>')
		expect(JSON.parse(options!)).toMatchObject({ filter })
	})

	it('escapes configured resource URLs in HTML attributes', async () => {
		const cdn = '/bundle.js?x=1&y=2" onerror="alert(1)'
		const theme = '/theme.css?x=1&y=2" onload="alert(1)'
		const app = new Elysia().use(
			openapi({ provider: 'swagger-ui', swagger: { cdn, theme } })
		)

		await app.modules

		const html = await app.handle(req('/openapi')).then((x) => x.text())

		expect(html).toContain('src="/bundle.js?x=1&amp;y=2&quot; onerror=&quot;alert(1)"')
		expect(html).toContain('href="/theme.css?x=1&amp;y=2&quot; onload=&quot;alert(1)"')
		expect(html).not.toContain(`src="${cdn}"`)
	})

	it('keeps Scalar configuration inside its data attribute', async () => {
		const url = "'><script>alert('config')</script>"
		const app = new Elysia().use(
			openapi({ provider: 'scalar', scalar: { url } as any, embedSpec: true })
		)

		await app.modules

		const html = await app.handle(req('/openapi')).then((x) => x.text())

		expect(html).not.toContain(url)
		expect(html).toContain('&#x27;&gt;&lt;script&gt;alert(&#x27;config&#x27;)&lt;/script&gt;')
	})

	it('keeps custom CSS inside the Scalar style element', async () => {
		const customCss = 'body::before { content: "</style><script>alert(1)</script> &"; }'
		const app = new Elysia().use(
			openapi({ provider: 'scalar', scalar: { customCss } as any })
		)

		await app.modules

		const html = await app.handle(req('/openapi')).then((x) => x.text())

		expect(html).not.toContain('</style><script>alert(1)</script>')
		expect(html).toContain('content: "\\00003c/style>\\00003cscript>alert(1)\\00003c/script> &";')
	})

	it('render RapiDoc provider', async () => {
		const app = new Elysia().use(
			openapi({
				provider: 'rapidoc',
				documentation: {
					info: {
						title: 'Elysia Documentation',
						description: 'Herrscher of Human',
						version: '1.0.0'
					}
				},
				rapidoc: {
					attributes: { 'mock-server': true, mcp: true }
				}
			})
		)

		await app.modules

		const res = await app.handle(req('/openapi'))
		expect(res.headers.get('content-type')).toContain('text/html')

		const html = await res.text()

		expect(html).toContain('<title>Elysia Documentation</title>')
		expect(html).toContain(
			'<script type="module" src="https://cdn.jsdelivr.net/npm/rapidoc@15/dist/rapidoc-min.js" crossorigin></script>'
		)
		expect(html).toContain(
			'<rapi-doc mock-server="true" mcp="true" spec-url="./openapi/json"></rapi-doc>'
		)
	})

	it('use custom RapiDoc version and bundle', async () => {
		const versioned = new Elysia().use(
			openapi({ provider: 'rapidoc', rapidoc: { version: '15.1.0' } })
		)
		const local = new Elysia().use(
			openapi({
				provider: 'rapidoc',
				rapidoc: { cdn: '/public/rapidoc-min.js' }
			})
		)

		await versioned.modules
		await local.modules

		expect(
			await versioned.handle(req('/openapi')).then((x) => x.text())
		).toContain('https://cdn.jsdelivr.net/npm/rapidoc@15.1.0/dist/rapidoc-min.js')
		expect(
			await local.handle(req('/openapi')).then((x) => x.text())
		).toContain('<script type="module" src="/public/rapidoc-min.js" crossorigin>')
	})

	it('escapes RapiDoc attribute values and rejects invalid names', async () => {
		const app = new Elysia().use(
			openapi({
				provider: 'rapidoc',
				rapidoc: {
					attributes: { 'heading-text': '"><script>alert(1)</script>' }
				}
			})
		)

		await app.modules

		const html = await app.handle(req('/openapi')).then((x) => x.text())

		expect(html).not.toContain('<script>alert(1)</script>')
		expect(html).toContain(
			'heading-text="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"'
		)

		expect(() =>
			new Elysia().use(
				openapi({
					provider: 'rapidoc',
					rapidoc: { attributes: { 'x onload': 'alert(1)' } }
				})
			)
		).toThrow('Invalid RapiDoc attribute name')

		// An inline event handler
		expect(() =>
			new Elysia().use(
				openapi({
					provider: 'rapidoc',
					rapidoc: { attributes: { onclick: 'alert(1)' } }
				})
			)
		).toThrow('Invalid RapiDoc attribute name')
	})

	it('embeds the spec in the RapiDoc page', async () => {
		const description = '</script><script>alert(1)</script>'
		const app = new Elysia()
			.use(
				openapi({
					provider: 'rapidoc',
					embedSpec: true,
					documentation: { info: { title: 'API', description, version: '1.0.0' } }
				})
			)
			.get('/hello', () => 'hi')

		await app.modules

		const html = await app.handle(req('/openapi')).then((x) => x.text())
		const spec = embeddedRapiDocSpec(html)

		expect(html).not.toContain('spec-url=')
		expect(html).not.toContain('<script>alert(1)</script>')
		expect(spec.info.description).toBe(description)
		expect(spec.paths['/hello']).toBeDefined()
	})

	it('passes a "__proto__" property to RapiDoc intact', async () => {
		// An own property named __proto__, as JSON.parse makes it. This checks
		// what the page hands to loadSpec(); RapiDoc keeps it from 15.1.1
		const properties = JSON.parse(
			'{"__proto__":{"type":"string"},"name":{"type":"string"}}'
		)
		const app = new Elysia().use(
			openapi({
				provider: 'rapidoc',
				embedSpec: true,
				documentation: {
					components: {
						schemas: { Pet: { type: 'object', properties } }
					}
				}
			})
		)

		await app.modules

		const html = await app.handle(req('/openapi')).then((x) => x.text())
		const pet = embeddedRapiDocSpec(html).components.schemas.Pet

		expect(Object.keys(pet.properties)).toEqual(['__proto__', 'name'])
		expect(Object.getPrototypeOf(pet.properties)).toBe(Object.prototype)
	})

	it('points RapiDoc at the spec from a nested path', async () => {
		const app = new Elysia().use(
			openapi({ provider: 'rapidoc', path: '/v2/openapi' })
		)

		await app.modules

		const html = await app.handle(req('/v2/openapi')).then((x) => x.text())
		const specUrl = html.match(/spec-url="([^"]*)"/)?.[1]

		// The browser resolves it against the page's URL
		const resolved = new URL(specUrl!, 'http://localhost/v2/openapi')
			.pathname
		expect(resolved).toBe('/v2/openapi/json')
		expect((await app.handle(req(resolved))).status).toBe(200)
	})

	it('points RapiDoc at a spec at the page folder itself', async () => {
		const app = new Elysia().use(
			openapi({
				provider: 'rapidoc',
				path: '/v2/openapi',
				specPath: '/v2/'
			})
		)

		await app.modules

		const html = await app.handle(req('/v2/openapi')).then((x) => x.text())
		const specUrl = html.match(/spec-url="([^"]*)"/)?.[1]

		expect(specUrl).toBe('./')
		const resolved = new URL(specUrl!, 'http://localhost/v2/openapi')
			.pathname
		expect(resolved).toBe('/v2/')
		expect((await app.handle(req(resolved))).status).toBe(200)
	})

	it('gives RapiDoc the address of an embedded spec', async () => {
		const servers = [{ url: './api' }, { url: '{basePath}/v1' }]
		const app = new Elysia().use(
			openapi({
				provider: 'rapidoc',
				path: '/v2/openapi',
				embedSpec: true,
				documentation: { servers }
			})
		)

		await app.modules

		const html = await app.handle(req('/v2/openapi')).then((x) => x.text())
		const [spec, options] = loadSpecArguments(html)

		// RapiDoc resolves relative server URLs against it, as OpenAPI says
		expect(options).toEqual({ url: './openapi/json' })
		expect(
			new URL(options.url, 'http://localhost/v2/openapi').pathname
		).toBe('/v2/openapi/json')
		expect(spec.servers).toEqual(servers)
		expect(html).not.toContain('spec-url=')
	})

	it('points RapiDoc at the spec from every address of the page', async () => {
		const cases = [
			{ path: '/openapi', route: '/openapi/json' },
			{ path: '/v2/openapi', route: '/v2/openapi/json' },
			{
				path: '/v2/openapi',
				specPath: '/spec.json',
				route: '/spec.json'
			},
			{ path: '/v2/openapi', specPath: '/v2/', route: '/v2/' },
			{
				path: '/a/b/docs',
				specPath: '/a/c/spec.json',
				route: '/a/c/spec.json'
			},
			// The default specPath of the site root is //json
			{ path: '/', route: '//json' }
		]

		for (const { path, specPath, route } of cases) {
			const app = new Elysia().use(
				openapi({ provider: 'rapidoc', path, specPath })
			)

			await app.modules
			expect((await app.handle(req(route))).status).toBe(200)

			// Elysia also serves the page with a trailing slash
			for (const page of path === '/' ? [path] : [path, `${path}/`]) {
				const html = await app.handle(req(page)).then((x) => x.text())
				const specUrl = html.match(/spec-url="([^"]*)"/)?.[1]

				// The browser resolves it against the page, also behind a
				// proxy that adds a path prefix the app doesn't see
				for (const prefix of ['', '/svc']) {
					const resolved = new URL(
						specUrl!,
						`http://localhost${prefix}${page}`
					).pathname
					expect(resolved).toBe(`${prefix}${route}`)
				}
			}
		}
	})

	it('points RapiDoc at the spec of an app mounted under a prefix', async () => {
		const cases = [
			{ specPath: undefined, route: '/api/openapi/json' },
			{ specPath: '/spec.json', route: '/api/spec.json' }
		]

		for (const { specPath, route } of cases) {
			const apps = [
				new Elysia({ prefix: '/api' }).use(
					openapi({ provider: 'rapidoc', specPath })
				),
				new Elysia().group('/api', (app) =>
					app.use(openapi({ provider: 'rapidoc', specPath }))
				)
			]

			for (const app of apps) {
				await app.modules
				expect((await app.handle(req(route))).status).toBe(200)

				for (const page of ['/api/openapi', '/api/openapi/']) {
					const html = await app
						.handle(req(page))
						.then((x) => x.text())
					const specUrl = html.match(/spec-url="([^"]*)"/)?.[1]

					for (const prefix of ['', '/svc']) {
						const resolved = new URL(
							specUrl!,
							`http://localhost${prefix}${page}`
						).pathname
						expect(resolved).toBe(`${prefix}${route}`)
					}
				}
			}
		}
	})

	it('takes the spec-url set in RapiDoc attributes', async () => {
		const rapidoc = {
			attributes: { 'spec-url': '/public/api/openapi/json' }
		}

		const linked = new Elysia().use(
			openapi({ provider: 'rapidoc', rapidoc })
		)
		await linked.modules
		const page = await linked.handle(req('/openapi')).then((x) => x.text())
		expect(page).toContain('spec-url="/public/api/openapi/json"')
		expect(page.match(/spec-url=/g)).toHaveLength(1)

		const embedded = new Elysia().use(
			openapi({ provider: 'rapidoc', rapidoc, embedSpec: true })
		)
		await embedded.modules
		const html = await embedded
			.handle(req('/openapi'))
			.then((x) => x.text())
		expect(loadSpecArguments(html)[1]).toEqual({
			url: '/public/api/openapi/json'
		})
		expect(html).not.toContain('spec-url=')
	})

	it('points RapiDoc at a specPath without a leading slash', async () => {
		const cases = [
			// Elysia registers both at the root: /docs/spec.json
			{ path: '/v2/openapi', specPath: 'docs/spec.json' },
			{ path: '/v2/openapi', specPath: 'v2/openapi/spec.json' },
			{ path: 'v2/openapi', specPath: 'v2/openapi/json' }
		]

		for (const { path, specPath } of cases) {
			const app = new Elysia().use(
				openapi({ provider: 'rapidoc', path, specPath })
			)

			await app.modules

			const page = `/${path.replace(/^\//, '')}`
			const html = await app.handle(req(page)).then((x) => x.text())
			const specUrl = html.match(/spec-url="([^"]*)"/)?.[1]
			expect(specUrl).toBeDefined()

			// The browser resolves spec-url against the page
			const resolved = new URL(specUrl!, `http://localhost${page}`).pathname
			expect(resolved).toBe(`/${specPath}`)
			expect((await app.handle(req(resolved))).status).toBe(200)
		}
	})

	it('use custom path', async () => {
		const app = new Elysia().use(
			openapi({
				path: '/v2/openapi'
			})
		)

		await app.modules

		const res = await app.handle(req('/v2/openapi'))
		expect(res.status).toBe(200)

		const resJson = await app.handle(req('/v2/openapi/json'))
		expect(resJson.status).toBe(200)
	})

	it('Swagger UI options', async () => {
		const app = new Elysia().use(
			openapi({
				provider: 'swagger-ui',
				swagger: {
					persistAuthorization: true
				}
			})
		)

		await app.modules

		const res = await app.handle(req('/openapi')).then((x) => x.text())
		const expected = `"persistAuthorization":true`

		expect(res.trim().includes(expected.trim())).toBe(true)
	})

	it('should not return content response when using Void type', async () => {
		const app = new Elysia().use(openapi()).get('/void', () => {}, {
			response: {
				204: t.Void({
					description: 'Void response'
				})
			}
		})

		await app.modules

		const res = await app.handle(req('/openapi/json'))
		expect(res.status).toBe(200)
		const response = await res.json()
		expect(response.paths['/void'].get.responses['204'].description).toBe(
			'Void response'
		)
		expect(response.paths['/void'].get.responses['204'].content).toEqual({
			description: 'Void response',
			type: 'void'
		})
	})

	it('should not return content response when using Undefined type', async () => {
		const app = new Elysia()
			.use(openapi())
			.get('/undefined', () => undefined, {
				response: {
					204: t.Undefined({
						description: 'Undefined response'
					})
				}
			})

		await app.modules

		const res = await app.handle(req('/openapi/json'))
		expect(res.status).toBe(200)
		const response = await res.json()
		expect(
			response.paths['/undefined'].get.responses['204'].description
		).toBe('Undefined response')
		expect(
			response.paths['/undefined'].get.responses['204'].content
		).toEqual({
			type: 'undefined',
			description: 'Undefined response'
		})
	})

	it('should not return content response when using Null type', async () => {
		const app = new Elysia().use(openapi()).get('/null', () => null, {
			response: {
				204: t.Null({
					description: 'Null response'
				})
			}
		})

		await app.modules

		const res = await app.handle(req('/openapi/json'))
		expect(res.status).toBe(200)
		const response = await res.json()
		expect(response.paths['/null'].get.responses['204'].description).toBe(
			'Null response'
		)
		expect(response.paths['/null'].get.responses['204'].content).toEqual({
			type: 'null',
			description: 'Null response'
		})
	})

	it('should set the required field to true when a request body is present', async () => {
		const app = new Elysia().use(openapi()).post('/post', () => {}, {
			body: t.Object({ name: t.String() })
		})

		await app.modules

		const res = await app.handle(req('/openapi/json'))
		expect(res.status).toBe(200)
		const response = await res.json()
		expect(response.paths['/post'].post.requestBody.required).toBe(true)
	})

	it('resolve optional param to param', async () => {
		const app = new Elysia().use(openapi()).get('/id/:id?', () => {})

		await app.modules

		const res = await app.handle(req('/openapi/json'))
		expect(res.status).toBe(200)
		const response = await res.json()
		expect(response.paths).toContainKey('/id/{id}')
	})

	it('should hide routes with hide = true from paths', async () => {
		const app = new Elysia()
			.use(openapi())
			.get('/public', 'omg')
			.guard({
				detail: {
					hide: true
				}
			})
			.get('/hidden', 'ok')

		await app.modules

		const res = await app.handle(req('/openapi/json'))
		expect(res.status).toBe(200)
		const response = await res.json()
		expect(response.paths['/public']).not.toBeUndefined()
		expect(response.paths['/hidden']).toBeUndefined()
	})

	it('should expand .all routes', async () => {
		const app = new Elysia().use(openapi()).all('/all', 'woah')

		await app.modules

		const res = await app.handle(req('/openapi/json'))
		expect(res.status).toBe(200)
		const response = await res.json()
		expect(Object.keys(response.paths['/all'])).toBeArrayOfSize(8)
	})
})
