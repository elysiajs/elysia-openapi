import { describe, it, expect } from 'bun:test'
import { Elysia, t } from 'elysia'

import { toOpenAPISchema } from '../../src/openapi'

const serializable = (
	a: Record<string, unknown> | undefined
): Record<string, unknown> | undefined => JSON.parse(JSON.stringify(a))

describe('OpenAPI > references', () => {
	const post = {
		params: t.Object({ id: t.Numeric() }),
		query: t.Object({ q: t.String() }),
		headers: t.Object({ 'x-req': t.String() }),
		body: t.String(),
		response: { 200: t.String() }
	}

	for (const [name, schema] of [
		['Unknown', t.Unknown()],
		['empty', {}]
	] as const)
		it(`ignores ${name} placeholders without blocking later references`, () => {
			const app = new Elysia().post('/:id', () => 'ok')
			const first = {
				'/:id': {
					post: {
						params: schema,
						query: schema,
						headers: schema,
						body: schema,
						response: { 200: schema }
					}
				}
			}
			const { paths } = toOpenAPISchema(app, undefined, first)
			const operation = paths['/{id}']?.post

			expect(operation?.requestBody).toBeUndefined()
			expect(operation?.responses).toBeUndefined()
			expect(operation?.parameters).toEqual([
				{
					in: 'path',
					name: 'id',
					required: true,
					schema: { type: 'string' }
				}
			])

			const combined = toOpenAPISchema(app, undefined, [
				first,
				{ '/:id': { post } }
			])
			const resolved = combined.paths['/{id}']?.post

			expect(resolved?.parameters).toEqual([
				{ in: 'path', name: 'id', required: true, schema: t.Numeric() },
				{ in: 'query', name: 'q', required: true, schema: t.String() },
				{
					in: 'header',
					name: 'x-req',
					required: true,
					schema: t.String()
				}
			])
			expect(resolved?.requestBody).toHaveProperty(
				'content.text/plain.schema',
				{ type: 'string' }
			)
			expect(resolved?.responses).toHaveProperty(
				'200.content.text/plain.schema',
				{ type: 'string' }
			)
		})

	it('prefers explicit unknown schemas and adds other referenced statuses', () => {
		const app = new Elysia().post(
			'/:id',
			{ body: t.Unknown(), response: t.Unknown({ description: 'Any' }) },
			() => 'ok'
		)
		const { paths } = toOpenAPISchema(app, undefined, {
			'/:id': {
				post: {
					...post,
					response: { ...post.response, 404: t.String() }
				}
			}
		})
		const operation = paths['/{id}']?.post

		expect(operation?.requestBody).toHaveProperty(
			'content.application/json.schema',
			{}
		)
		expect(operation?.responses).toHaveProperty(
			'200.content.application/json.schema',
			{ description: 'Any' }
		)
		expect(operation?.responses).toHaveProperty(
			'404.content.text/plain.schema',
			{
				type: 'string'
			}
		)
	})

	it('use references when schema is not available', () => {
		const app = new Elysia().get('/', () => {})

		const schema = toOpenAPISchema(app, undefined, {
			'/': {
				get: {
					params: {} as any,
					query: {} as any,
					headers: {} as any,
					body: {} as any,
					response: {
						200: t.Object({
							name: t.Literal('lilith')
						})
					}
				}
			}
		})

		expect(serializable(schema)).toEqual({
			components: {
				schemas: {}
			},
			paths: {
				'/': {
					get: {
						operationId: 'getIndex',
						responses: {
							'200': {
								content: {
									'application/json': {
										schema: {
											properties: {
												name: {
													const: 'lilith',
													type: 'string'
												}
											},
											required: ['name'],
											type: 'object'
										}
									}
								},
								description: 'Response for status 200'
							}
						}
					}
				}
			}
		})
	})

	it('prefers schema over definition', () => {
		const app = new Elysia().get('/', {
			query: t.Object({
				id: t.Number()
			}),
			response: t.Object({
				name: t.Literal('fouco')
			})
		}, () => ({ name: 'fouco' }) as const)

		const schema = toOpenAPISchema(app, undefined, {
			'/': {
				get: {
					params: {} as any,
					query: {} as any,
					headers: {} as any,
					body: {} as any,
					response: {
						200: t.Object({
							name: t.Literal('lilith')
						})
					}
				}
			}
		})

		expect(serializable(schema)).toEqual({
			components: {
				schemas: {}
			},
			paths: {
				'/': {
					get: {
						operationId: 'getIndex',
						parameters: [
							{
								in: 'query',
								name: 'id',
								required: true,
								schema: {
									type: 'number'
								}
							}
						],
						responses: {
							'200': {
								content: {
									'application/json': {
										schema: {
											properties: {
												name: {
													const: 'fouco',
													type: 'string'
												}
											},
											required: ['name'],
											type: 'object'
										}
									}
								},
								description: 'Response for status 200'
							}
						}
					}
				}
			}
		})
	})

	it('use multiple references', () => {
		const app = new Elysia().get('/', () => {})

		const schema = toOpenAPISchema(app, undefined, [
			{
				'/': {
					get: {
						params: {} as any,
						query: {} as any,
						headers: {} as any,
						body: {} as any,
						response: {
							200: t.Object({
								name: t.Literal('lilith')
							})
						}
					}
				}
			},
			{
				'/': {
					get: {
						params: {} as any,
						query: t.Object({
							id: t.Number()
						}),
						headers: {} as any,
						body: {} as any,
						response: {}
					}
				}
			}
		])

		expect(serializable(schema)).toEqual({
			components: {
				schemas: {}
			},
			paths: {
				'/': {
					get: {
						operationId: 'getIndex',
						parameters: [
							{
								in: 'query',
								name: 'id',
								required: true,
								schema: {
									type: 'number'
								}
							}
						],
						responses: {
							'200': {
								content: {
									'application/json': {
										schema: {
											properties: {
												name: {
													const: 'lilith',
													type: 'string'
												}
											},
											required: ['name'],
											type: 'object'
										}
									}
								},
								description: 'Response for status 200'
							}
						}
					}
				}
			}
		})
	})
})
