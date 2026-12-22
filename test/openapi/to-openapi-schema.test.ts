import { describe, it, expect } from 'bun:test'
import { Elysia, t, type AnySchema } from 'elysia'
import type { AnyElysia } from 'elysia/base'

import { toOpenAPISchema, withHeaders } from '../../src/openapi'
import { z } from 'zod'
import { type } from 'arktype'

const is = <T extends AnyElysia>(
	app: T,
	schema: {
		paths: Record<string, any>
		components: Record<string, any>
	}
) => {
	expect(JSON.parse(JSON.stringify(toOpenAPISchema(app)))).toEqual(schema)

	expect(JSON.parse(JSON.stringify(toOpenAPISchema(app)))).not.toEqual({
		...schema,
		paths: {
			...schema.paths,
			'/non-existent-path': {}
		}
	})
}

describe('OpenAPI > toOpenAPISchema', () => {
	it('keeps explicit unknown request bodies and component models', () => {
		const body = t.Unknown({ description: 'Raw payload' })
		const app = new Elysia()
			.model('RawPayload', t.Unknown())
			.post('/bare', { body: t.Unknown() }, () => 'ok')
			.post('/desc', { body }, () => 'ok')
			.post('/ref', { body: 'RawPayload' }, () => 'ok')
		const { paths, components } = toOpenAPISchema(app)
		const requestBody = (path: string) => paths[path]?.post?.requestBody
		const schema = 'content.application/json.schema'
		const ref = '#/components/schemas/RawPayload'

		expect(requestBody('/bare')).toHaveProperty('required', true)
		expect(requestBody('/bare')).toHaveProperty(schema, {})
		expect(requestBody('/desc')).toHaveProperty(schema, {
			description: 'Raw payload'
		})
		expect(requestBody('/ref')).toHaveProperty(schema, { $ref: ref })
		expect(components.schemas.RawPayload).toEqual({ $id: ref })
	})

	const tracedUnknown = withHeaders(t.Unknown(), { 'x-trace': t.Unknown() })
	const tracedResponse = {
		200: {
			description: 'Response for status 200',
			content: { 'application/json': { schema: {} } },
			headers: { 'x-trace': { schema: {} } }
		}
	}
	const describedResponse = (description: string) => ({
		200: {
			description,
			content: { 'application/json': { schema: { description } } }
		}
	})

	it('keeps explicit unknown responses, statuses, descriptions and headers', () => {
		const response = t.Unknown({ description: 'Any' })
		const app = new Elysia()
			.get('/bare', { response: t.Unknown() }, () => 'ok')
			.get('/created', { response: { 201: t.Unknown() } }, () => 'ok')
			.get('/desc', { response }, () => 'ok')
			.get('/headers', { response: tracedUnknown }, () => 'ok')
		const { paths } = toOpenAPISchema(app)
		const content = { 'application/json': { schema: {} } }

		expect(paths['/bare']?.get?.responses).toEqual({
			200: { description: 'Response for status 200', content }
		})
		expect(paths['/created']?.get?.responses).toEqual({
			201: { description: 'Response for status 201', content }
		})
		expect(paths['/desc']?.get?.responses).toEqual(describedResponse('Any'))
		expect(paths['/headers']?.get?.responses).toEqual(tracedResponse)
	})

	const guarded = (...responses: AnySchema[]) => {
		const app = new Elysia()
		for (const response of responses)
			app.guard({ schema: 'merge', response })

		const { paths } = toOpenAPISchema(app.get('/', () => 'ok'))
		return paths['/']?.get?.responses
	}

	it('preserves unknown descriptions and headers on a single merged guard', () => {
		const response = t.Unknown({ description: 'Guarded' })
		expect(guarded(response)).toEqual(describedResponse('Guarded'))
		expect(guarded(tracedUnknown)).toEqual(tracedResponse)
	})

	it('treats bare unknown as an identity when merging guards', () => {
		const traced = withHeaders(t.String(), { 'x-trace': t.String() })
		const expected = {
			200: {
				description: 'Response for status 200',
				content: { 'text/plain': { schema: { type: 'string' } } },
				headers: { 'x-trace': { schema: { type: 'string' } } }
			}
		} as const

		expect(guarded(traced, t.Unknown())).toEqual(expected)
		expect(guarded(t.Unknown(), traced)).toEqual(expected)
		const schema = '200.content.application/json.schema'
		expect(guarded(t.Unknown(), t.Unknown())).toHaveProperty(schema, {})

		const object = t.Object({ a: t.String() })
		const extra = t.Unknown({ description: 'Extra' })
		expect(guarded(object, t.Unknown())).toHaveProperty(schema, object)
		expect(guarded(object, extra)).toHaveProperty(schema)
	})

	it('work', () => {
		const app = new Elysia().get('/user', () => 'hello')

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user': {
					get: {
						operationId: 'getUser'
					}
				}
			}
		})
	})

	it('handle params', () => {
		const app = new Elysia().get(
			'/user/:user',
			{
				params: t.Object({
					user: t.Number()
				})
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user/{user}': {
					get: {
						operationId: 'getUserByUser',
						parameters: [
							{
								in: 'path',
								name: 'user',
								required: true,
								schema: {
									type: 'number'
								}
							}
						]
					}
				}
			}
		})
	})

	it('handle headers', () => {
		const app = new Elysia().get(
			'/user',
			{
				headers: t.Object({
					'x-user-name': t.Literal('Lilith')
				})
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user': {
					get: {
						operationId: 'getUser',
						parameters: [
							{
								in: 'header',
								name: 'x-user-name',
								required: true,
								schema: {
									type: 'string',
									const: 'Lilith'
								}
							}
						]
					}
				}
			}
		})
	})

	it('handle query', () => {
		const app = new Elysia().get(
			'/user',
			{
				query: t.Object({
					name: t.Literal('Lilith')
				})
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user': {
					get: {
						operationId: 'getUser',
						parameters: [
							{
								in: 'query',
								name: 'name',
								required: true,
								schema: {
									type: 'string',
									const: 'Lilith'
								}
							}
						]
					}
				}
			}
		})
	})

	it('handle cookie', () => {
		const app = new Elysia().get(
			'/user',
			{
				cookie: t.Object({
					name: t.Literal('Lilith')
				})
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user': {
					get: {
						operationId: 'getUser',
						parameters: [
							{
								in: 'cookie',
								name: 'name',
								required: true,
								schema: {
									type: 'string',
									const: 'Lilith'
								}
							}
						]
					}
				}
			}
		})
	})

	it('handle body', () => {
		const app = new Elysia().post(
			'/user',
			{
				body: t.Object({
					name: t.Literal('Lilith')
				})
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user': {
					post: {
						operationId: 'postUser',
						requestBody: {
							content: {
								'application/json': {
									schema: {
										properties: {
											name: {
												const: 'Lilith',
												type: 'string'
											}
										},
										required: ['name'],
										type: 'object'
									}
								},
								'application/x-www-form-urlencoded': {
									schema: {
										properties: {
											name: {
												const: 'Lilith',
												type: 'string'
											}
										},
										required: ['name'],
										type: 'object'
									}
								},
								'multipart/form-data': {
									schema: {
										properties: {
											name: {
												const: 'Lilith',
												type: 'string'
											}
										},
										required: ['name'],
										type: 'object'
									}
								}
							},
							required: true
						}
					}
				}
			}
		})
	})

	it('handle arrayBuffer request body', () => {
		const app = new Elysia().post(
			'/upload',
			{
				parse: 'arrayBuffer',
				body: t.Any({ description: 'Binary file data' })
			},
			() => 'ok'
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/upload': {
					post: {
						operationId: 'postUpload',
						requestBody: {
							description: 'Binary file data',
							content: {
								'application/octet-stream': {
									schema: {
										description: 'Binary file data'
									}
								}
							},
							required: true
						}
					}
				}
			}
		})
	})

	it('handle response', () => {
		const app = new Elysia().get(
			'/user',
			{
				response: t.Object({
					name: t.Literal('Lilith')
				})
			},
			() => ({ name: 'Lilith' }) as const
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user': {
					get: {
						operationId: 'getUser',
						responses: {
							'200': {
								content: {
									'application/json': {
										schema: {
											properties: {
												name: {
													const: 'Lilith',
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

	it('handle response headers', () => {
		const app = new Elysia().get(
			'/user',
			{
				response: withHeaders(
					t.Object({
						name: t.Literal('Lilith')
					}),
					{
						'x-request-id': t.String()
					}
				)
			},
			() => ({ name: 'Lilith' }) as const
		)

		const schema = JSON.parse(JSON.stringify(toOpenAPISchema(app)))
		const response = schema.paths['/user'].get.responses['200']

		expect(response.headers).toEqual({
			'x-request-id': {
				schema: {
					type: 'string'
				}
			}
		})
		expect(
			response.content['application/json'].schema.headers
		).toBeUndefined()
	})

	it('handle multiple response status', () => {
		const app = new Elysia().get(
			'/user',
			{
				response: {
					200: t.Object({
						name: t.Literal('Fouco')
					}),
					404: t.Object({
						name: t.Literal('Lilith')
					})
				}
			},
			() => ({ name: 'Lilith' }) as const
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user': {
					get: {
						operationId: 'getUser',
						responses: {
							'200': {
								content: {
									'application/json': {
										schema: {
											properties: {
												name: {
													const: 'Fouco',
													type: 'string'
												}
											},
											required: ['name'],
											type: 'object'
										}
									}
								},
								description: 'Response for status 200'
							},
							'404': {
								content: {
									'application/json': {
										schema: {
											properties: {
												name: {
													const: 'Lilith',
													type: 'string'
												}
											},
											required: ['name'],
											type: 'object'
										}
									}
								},
								description: 'Response for status 404'
							}
						}
					}
				}
			}
		})
	})

	it('handle response headers on multiple status responses', () => {
		const app = new Elysia().get(
			'/user',
			{
				response: {
					200: withHeaders(
						t.Object({
							name: t.Literal('Fouco')
						}),
						{
							'x-rate-limit': t.Number()
						}
					),
					404: t.Object({
						name: t.Literal('Lilith')
					})
				}
			},
			() => ({ name: 'Lilith' }) as const
		)

		const schema = JSON.parse(JSON.stringify(toOpenAPISchema(app)))
		const responses = schema.paths['/user'].get.responses

		expect(responses['200'].headers).toEqual({
			'x-rate-limit': {
				schema: {
					type: 'number'
				}
			}
		})
		expect(responses['404'].headers).toBeUndefined()
	})

	it('does not mutate reused response schema when adding headers', () => {
		const response = t.Object({
			name: t.String()
		})

		const app = new Elysia()
			.get(
				'/with-headers',
				{
					response: withHeaders(response, {
						'x-request-id': t.String()
					})
				},
				() => ({ name: 'Lilith' })
			)
			.get('/without-headers', { response }, () => ({ name: 'Lilith' }))

		const schema = JSON.parse(JSON.stringify(toOpenAPISchema(app)))

		expect('headers' in response).toBe(false)
		expect(
			schema.paths['/with-headers'].get.responses['200'].headers
		).toEqual({
			'x-request-id': {
				schema: {
					type: 'string'
				}
			}
		})
		expect(
			schema.paths['/without-headers'].get.responses['200'].headers
		).toBeUndefined()
	})

	it('handle every parameters together', () => {
		const app = new Elysia().post(
			'/id/:id',
			{
				body: t.Object({
					age: t.Number()
				}),
				params: t.Object({
					id: t.Number()
				}),
				query: t.Object({
					name: t.Literal('Lilith')
				}),
				headers: t.Object({
					'x-user-name': t.Literal('Lilith')
				}),
				cookie: t.Object({
					session: t.String()
				}),
				response: {
					200: t.Object({
						name: t.Literal('Fouco')
					}),
					404: t.Object({
						name: t.Literal('Lilith')
					})
				}
			},
			() => ({ name: 'Lilith' }) as const
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/id/{id}': {
					post: {
						operationId: 'postIdById',
						parameters: [
							{
								in: 'path',
								name: 'id',
								required: true,
								schema: {
									type: 'number'
								}
							},
							{
								in: 'query',
								name: 'name',
								required: true,
								schema: {
									const: 'Lilith',
									type: 'string'
								}
							},
							{
								in: 'header',
								name: 'x-user-name',
								required: true,
								schema: {
									const: 'Lilith',
									type: 'string'
								}
							},
							{
								in: 'cookie',
								name: 'session',
								required: true,
								schema: {
									type: 'string'
								}
							}
						],
						requestBody: {
							content: {
								'application/json': {
									schema: {
										properties: {
											age: {
												type: 'number'
											}
										},
										required: ['age'],
										type: 'object'
									}
								},
								'application/x-www-form-urlencoded': {
									schema: {
										properties: {
											age: {
												type: 'number'
											}
										},
										required: ['age'],
										type: 'object'
									}
								},
								'multipart/form-data': {
									schema: {
										properties: {
											age: {
												type: 'number'
											}
										},
										required: ['age'],
										type: 'object'
									}
								}
							},
							required: true
						},
						responses: {
							'200': {
								content: {
									'application/json': {
										schema: {
											properties: {
												name: {
													const: 'Fouco',
													type: 'string'
												}
											},
											required: ['name'],
											type: 'object'
										}
									}
								},
								description: 'Response for status 200'
							},
							'404': {
								content: {
									'application/json': {
										schema: {
											properties: {
												name: {
													const: 'Lilith',
													type: 'string'
												}
											},
											required: ['name'],
											type: 'object'
										}
									}
								},
								description: 'Response for status 404'
							}
						}
					}
				}
			}
		})
	})

	it('handle params', () => {
		const app = new Elysia().get(
			'/user/:user',
			{
				params: t.Object({
					user: t.Number()
				})
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user/{user}': {
					get: {
						operationId: 'getUserByUser',
						parameters: [
							{
								in: 'path',
								name: 'user',
								required: true,
								schema: {
									type: 'number'
								}
							}
						]
					}
				}
			}
		})
	})

	it('inline reference params', () => {
		const model = new Elysia().model(
			'headers',
			t.Object({
				'x-user-name': t.Literal('Lilith')
			})
		)

		const app = new Elysia().use(model).get(
			'/user/:user',
			{
				headers: 'headers'
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {
					headers: {
						$id: '#/components/schemas/headers',
						properties: {
							'x-user-name': {
								const: 'Lilith',
								type: 'string'
							}
						},
						required: ['x-user-name'],
						type: 'object'
					}
				}
			},
			paths: {
				'/user/{user}': {
					get: {
						operationId: 'getUserByUser',
						parameters: [
							{
								in: 'path',
								name: 'user',
								required: true,
								schema: {
									type: 'string'
								}
							},
							{
								in: 'header',
								name: 'x-user-name',
								required: true,
								schema: {
									const: 'Lilith',
									type: 'string'
								}
							}
						]
					}
				}
			}
		})
	})

	it('inline reference query', () => {
		const model = new Elysia().model(
			'query',
			t.Object({
				name: t.Literal('Lilith')
			})
		)

		const app = new Elysia().use(model).get(
			'/user',
			{
				query: 'query'
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {
					query: {
						$id: '#/components/schemas/query',
						properties: {
							name: {
								const: 'Lilith',
								type: 'string'
							}
						},
						required: ['name'],
						type: 'object'
					}
				}
			},
			paths: {
				'/user': {
					get: {
						operationId: 'getUser',
						parameters: [
							{
								in: 'query',
								name: 'name',
								required: true,
								schema: {
									const: 'Lilith',
									type: 'string'
								}
							}
						]
					}
				}
			}
		})
	})

	it('normalizes referenced query schemas for the configured version', () => {
		const model = new Elysia().model(
			'query',
			t.Object({
				value: t.Union([t.String(), t.Null()])
			})
		)
		const app = new Elysia().use(model).get(
			'/user',
			{
				query: 'query'
			},
			() => 'hello'
		)

		const schema = JSON.parse(
			JSON.stringify(
				toOpenAPISchema(app, undefined, undefined, undefined, '3.0.3')
			)
		)

		expect(schema.paths['/user'].get.parameters[0].schema).toEqual({
			type: 'string',
			nullable: true
		})
	})

	it('inline reference cookie', () => {
		const model = new Elysia().model(
			'cookie',
			t.Object({
				name: t.Literal('Lilith')
			})
		)

		const app = new Elysia().use(model).get(
			'/user',
			{
				cookie: 'cookie'
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {
					cookie: {
						$id: '#/components/schemas/cookie',
						properties: {
							name: {
								const: 'Lilith',
								type: 'string'
							}
						},
						required: ['name'],
						type: 'object'
					}
				}
			},
			paths: {
				'/user': {
					get: {
						operationId: 'getUser',
						parameters: [
							{
								in: 'cookie',
								name: 'name',
								required: true,
								schema: {
									const: 'Lilith',
									type: 'string'
								}
							}
						]
					}
				}
			}
		})
	})

	it('reference body', () => {
		const model = new Elysia().model(
			'body',
			t.Object({
				name: t.Literal('Lilith')
			})
		)

		const app = new Elysia().use(model).post(
			'/user',
			{
				body: 'body'
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {
					body: {
						$id: '#/components/schemas/body',
						properties: {
							name: {
								const: 'Lilith',
								type: 'string'
							}
						},
						required: ['name'],
						type: 'object'
					}
				}
			},
			paths: {
				'/user': {
					post: {
						operationId: 'postUser',
						requestBody: {
							content: {
								'application/json': {
									schema: {
										$ref: '#/components/schemas/body'
									}
								},
								'application/x-www-form-urlencoded': {
									schema: {
										$ref: '#/components/schemas/body'
									}
								},
								'multipart/form-data': {
									schema: {
										$ref: '#/components/schemas/body'
									}
								}
							},
							required: true
						}
					}
				}
			}
		})
	})

	it('reference response', () => {
		const model = new Elysia().model({
			lilith: t.Object({
				name: t.Literal('Lilith')
			})
		})

		const app = new Elysia().use(model).post(
			'/user',
			{
				response: 'lilith'
			},
			() =>
				({
					name: 'Lilith'
				}) as const
		)

		is(app, {
			components: {
				schemas: {
					lilith: {
						$id: '#/components/schemas/lilith',
						properties: {
							name: {
								const: 'Lilith',
								type: 'string'
							}
						},
						required: ['name'],
						type: 'object'
					}
				}
			},
			paths: {
				'/user': {
					post: {
						operationId: 'postUser',
						responses: {
							'200': {
								content: {
									'application/json': {
										schema: {
											$ref: '#/components/schemas/lilith'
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

	it('normalizes nested TypeBox refs', () => {
		const app = new Elysia()
			.model(
				'user',
				t.Object({
					name: t.String()
				})
			)
			.get(
				'/profile',
				{
					response: t.Object({
						user: t.Ref('user')
					})
				},
				() => ({ user: { name: 'Lilith' } })
			)

		const schema = JSON.parse(JSON.stringify(toOpenAPISchema(app)))

		expect(
			schema.paths['/profile'].get.responses['200'].content[
				'application/json'
			].schema.properties.user
		).toEqual({
			$ref: '#/components/schemas/user'
		})
	})

	it('reference multiple response', () => {
		const model = new Elysia().model({
			lilith: t.Object({
				name: t.Literal('Lilith')
			}),
			fouco: t.Object({
				name: t.Literal('Fouco')
			})
		})

		const app = new Elysia().use(model).post(
			'/user',
			{
				response: {
					200: 'fouco',
					404: 'lilith'
				}
			},
			() =>
				({
					name: 'Lilith'
				}) as const
		)

		is(app, {
			components: {
				schemas: {
					lilith: {
						$id: '#/components/schemas/lilith',
						properties: {
							name: {
								const: 'Lilith',
								type: 'string'
							}
						},
						required: ['name'],
						type: 'object'
					},
					fouco: {
						$id: '#/components/schemas/fouco',
						properties: {
							name: {
								const: 'Fouco',
								type: 'string'
							}
						},
						required: ['name'],
						type: 'object'
					}
				}
			},
			paths: {
				'/user': {
					post: {
						operationId: 'postUser',
						responses: {
							'200': {
								content: {
									'application/json': {
										schema: {
											$ref: '#/components/schemas/fouco'
										}
									}
								},
								description: 'Response for status 200'
							},
							'404': {
								content: {
									'application/json': {
										schema: {
											$ref: '#/components/schemas/lilith'
										}
									}
								},
								description: 'Response for status 404'
							}
						}
					}
				}
			}
		})
	})

	it('accept detail', () => {
		const app = new Elysia().get(
			'/user',
			{
				detail: {
					summary: 'Get User',
					description: 'Hello User',
					tags: ['User']
				}
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user': {
					get: {
						summary: 'Get User',
						operationId: 'getUser',
						description: 'Hello User',
						tags: ['User']
					}
				}
			}
		})
	})

	it('inherits tags from constructor', () => {
		const app = new Elysia({ tags: ['User'] })
			.use(new Elysia().get('/user', () => 'hello'))
			.get('/self', '')

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user': {
					get: {
						operationId: 'getUser',
						tags: ['User']
					}
				},
				'/self': {
					get: {
						operationId: 'getSelf',
						tags: ['User']
					}
				}
			}
		})
	})

	it('use custom operationId', () => {
		const app = new Elysia().get(
			'/user',
			{
				detail: {
					operationId: 'helloUser'
				}
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user': {
					get: {
						operationId: 'helloUser'
					}
				}
			}
		})
	})

	it('has path parameter without schema argument', () => {
		const app = new Elysia().get('/user/:user/id/:id', () => 'hello')

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user/{user}/id/{id}': {
					get: {
						operationId: 'getUserByUserIdById',
						parameters: [
							{
								in: 'path',
								name: 'user',
								required: true,
								schema: {
									type: 'string'
								}
							},
							{
								in: 'path',
								name: 'id',
								required: true,
								schema: {
									type: 'string'
								}
							}
						]
					}
				}
			}
		})
	})

	it('list all possible path', () => {
		const app = new Elysia().get('/user/:user?/id/:id?', () => 'hello')

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user/id': {
					get: {
						operationId: 'getUserId',
						parameters: [
							{
								in: 'path',
								name: 'user',
								required: true,
								schema: {
									type: 'string'
								}
							},
							{
								in: 'path',
								name: 'id',
								required: true,
								schema: {
									type: 'string'
								}
							}
						]
					}
				},
				'/user/id/{id}': {
					get: {
						operationId: 'getUserIdById',
						parameters: [
							{
								in: 'path',
								name: 'user',
								required: true,
								schema: {
									type: 'string'
								}
							},
							{
								in: 'path',
								name: 'id',
								required: true,
								schema: {
									type: 'string'
								}
							}
						]
					}
				},
				'/user/{user}/id': {
					get: {
						operationId: 'getUserByUserId',
						parameters: [
							{
								in: 'path',
								name: 'user',
								required: true,
								schema: {
									type: 'string'
								}
							},
							{
								in: 'path',
								name: 'id',
								required: true,
								schema: {
									type: 'string'
								}
							}
						]
					}
				},
				'/user/{user}/id/{id}': {
					get: {
						operationId: 'getUserByUserIdById',
						parameters: [
							{
								in: 'path',
								name: 'user',
								required: true,
								schema: {
									type: 'string'
								}
							},
							{
								in: 'path',
								name: 'id',
								required: true,
								schema: {
									type: 'string'
								}
							}
						]
					}
				}
			}
		})
	})

	it('exclude handle body get and head', () => {
		const app = new Elysia()
			.get(
				'/user',
				{
					body: t.Object({
						name: t.Literal('Lilith')
					})
				},
				() => 'hello'
			)
			.head(
				'/user',
				{
					body: t.Object({
						name: t.Literal('Lilith')
					})
				},
				() => 'hello'
			)

		is(app, {
			components: {
				schemas: {}
			},
			paths: {
				'/user': {
					get: {
						operationId: 'getUser'
					},
					head: {
						operationId: 'headUser'
					}
				}
			}
		})
	})

	it('keeps dotted API paths while excluding file-like static paths', () => {
		const app = new Elysia()
			.get('/test.2', () => 'hello')
			.group('/v1.2', (app) =>
				app.get('/test', () => ({
					status: 'ok'
				}))
			)
			.get('/favicon.ico', () => 'icon')

		const schema = JSON.parse(JSON.stringify(toOpenAPISchema(app)))

		expect(schema.paths['/test.2']).toBeDefined()
		expect(schema.paths['/v1.2/test']).toBeDefined()
		expect(schema.paths['/favicon.ico']).toBeUndefined()
	})

	it('keeps regex path exclusion stable for global patterns', () => {
		const app = new Elysia()
			.get('/internal/a', () => 'hidden')
			.get('/internal/b', () => 'hidden')
			.get('/public', () => 'visible')

		const schema = JSON.parse(
			JSON.stringify(
				toOpenAPISchema(app, {
					paths: [/^\/internal/g]
				})
			)
		)

		expect(schema.paths['/internal/a']).toBeUndefined()
		expect(schema.paths['/internal/b']).toBeUndefined()
		expect(schema.paths['/public']).toBeDefined()
	})

	it('response accept annotation', () => {
		const model = new Elysia().model({
			lilith: t.Object(
				{
					name: t.Literal('Lilith')
				},
				{
					description: 'Existed'
				}
			)
		})

		const app = new Elysia().use(model).post(
			'/user',
			{
				response: {
					200: t.Object(
						{
							name: t.Literal('Fouco')
						},
						{
							description: 'Demon Lord and Rhythm Gamer'
						}
					),
					404: 'lilith'
				}
			},
			() =>
				({
					name: 'Lilith'
				}) as const
		)

		is(app, {
			components: {
				schemas: {
					lilith: {
						$id: '#/components/schemas/lilith',
						description: 'Existed',
						properties: {
							name: {
								const: 'Lilith',
								type: 'string'
							}
						},
						required: ['name'],
						type: 'object'
					}
				}
			},
			paths: {
				'/user': {
					post: {
						operationId: 'postUser',
						responses: {
							'200': {
								content: {
									'application/json': {
										schema: {
											description:
												'Demon Lord and Rhythm Gamer',
											properties: {
												name: {
													const: 'Fouco',
													type: 'string'
												}
											},
											required: ['name'],
											type: 'object'
										}
									}
								},
								description: 'Demon Lord and Rhythm Gamer'
							},
							'404': {
								content: {
									'application/json': {
										schema: {
											$ref: '#/components/schemas/lilith'
										}
									}
								},
								description: 'Existed'
							}
						}
					}
				}
			}
		})
	})

	it('body should be text/plain on primitive value', () => {
		const model = new Elysia().model('lilith', t.Literal('Lilith'))

		const app = new Elysia().use(model).post(
			'/user',
			{
				body: 'lilith'
			},
			() => 'hello'
		)

		is(app, {
			components: {
				schemas: {
					lilith: {
						$id: '#/components/schemas/lilith',
						const: 'Lilith',
						type: 'string'
					}
				}
			},
			paths: {
				'/user': {
					post: {
						operationId: 'postUser',
						requestBody: {
							content: {
								'text/plain': {
									schema: {
										$ref: '#/components/schemas/lilith'
									}
								}
							},
							required: true
						}
					}
				}
			}
		})
	})

	it('merge multiple standard standalone schema', () => {
		const app = new Elysia()
			.macro({
				fooBar: {
					query: z.object({
						foo: z.optional(z.string())
					}),
					derive({ query }: { query: any }) {
						return { test: query.foo ? 'foo' : 'bar' }
					}
				}
			})
			.get(
				'/',
				{
					query: z.object({
						bar: z.optional(z.string())
					}),
					fooBar: true
				},
				({ test, query }) => {
					const { foo, bar } = query
					return { ok: true, test, foo, bar }
				}
			)

		is(app, {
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
								name: 'bar',
								required: false,
								schema: {
									type: 'string'
								}
							},
							{
								in: 'query',
								name: 'foo',
								required: false,
								schema: {
									type: 'string'
								}
							}
						]
					}
				}
			}
		})
	})

	it('include body schema when parse is "none"', () => {
		const app = new Elysia().post(
			'/echo',
			{
				body: t.Object({ input: t.String() }),
				parse: 'none'
			},
			({ request }) => request
		)

		const schema = JSON.parse(JSON.stringify(toOpenAPISchema(app)))

		expect(schema.paths['/echo'].post.requestBody).toBeDefined()
		expect(schema.paths['/echo'].post.requestBody.content).toBeDefined()
		expect(
			schema.paths['/echo'].post.requestBody.content['application/json']
		).toBeDefined()
		expect(
			schema.paths['/echo'].post.requestBody.content['application/json']
				.schema
		).toEqual({
			type: 'object',
			properties: {
				input: { type: 'string' }
			},
			required: ['input']
		})
	})
})

describe('OpenAPI > ArkType', () => {
	// ArkType emits the JSON Schema `$schema` dialect on each converted schema.
	const $schema = 'https://json-schema.org/draft/2020-12/schema'

	// Body schemas are mirrored across every accepted content type.
	const body = (s: Record<string, unknown>) => ({
		content: {
			'application/json': { schema: s },
			'application/x-www-form-urlencoded': { schema: s },
			'multipart/form-data': { schema: s }
		},
		required: true
	})

	const doc = (app: AnyElysia) =>
		JSON.parse(JSON.stringify(toOpenAPISchema(app)))

	// https://github.com/elysiajs/elysia/issues/1844
	it('degrades a predicate (string.date) instead of dropping the schema', () => {
		const app = new Elysia().post(
			'/bug',
			{ body: type({ date: 'string.date' }) },
			() => 'ok'
		)

		is(app, {
			components: { schemas: {} },
			paths: {
				'/bug': {
					post: {
						operationId: 'postBug',
						requestBody: body({
							$schema,
							type: 'object',
							properties: { date: { type: 'string' } },
							required: ['date']
						})
					}
				}
			}
		})
	})

	it('maps a Date to string/date-time', () => {
		const app = new Elysia().post(
			'/at',
			{ body: type({ at: 'Date' }) },
			() => 'ok'
		)

		is(app, {
			components: { schemas: {} },
			paths: {
				'/at': {
					post: {
						operationId: 'postAt',
						requestBody: body({
							$schema,
							type: 'object',
							properties: {
								at: { type: 'string', format: 'date-time' }
							},
							required: ['at']
						})
					}
				}
			}
		})
	})

	it('leaves a predicate-free schema unchanged', () => {
		const app = new Elysia().post(
			'/plain',
			{ body: type({ name: 'string', age: 'number' }) },
			() => 'ok'
		)

		expect(
			doc(app).paths['/plain'].post.requestBody.content[
				'application/json'
			].schema
		).toEqual({
			$schema,
			type: 'object',
			properties: { name: { type: 'string' }, age: { type: 'number' } },
			required: ['age', 'name']
		})
	})

	// Morphs (e.g. `string.date.parse`) previously threw `code: "morph"` and
	// dropped the schema; the `default` fallback degrades them to the base type.
	it('degrades a morph (string.date.parse) instead of dropping the schema', () => {
		const app = new Elysia().post(
			'/morph',
			{ body: type({ when: 'string.date.parse' }) },
			() => 'ok'
		)

		const op = doc(app).paths['/morph'].post

		expect(op.requestBody).toBeDefined()
		expect(
			op.requestBody.content['application/json'].schema.properties.when
		).toEqual({ type: 'string' })
	})

	it('lets a user-supplied mapJsonSchema.arktype override win', () => {
		const app = new Elysia().post(
			'/override',
			{ body: type({ date: 'string.date' }) },
			() => 'ok'
		)

		const override = {
			type: 'object',
			properties: { date: { type: 'string', format: 'overridden' } },
			required: ['date']
		}

		const result = JSON.parse(
			JSON.stringify(
				toOpenAPISchema(app, undefined, undefined, {
					arktype: () => override
				})
			)
		)

		expect(
			result.paths['/override'].post.requestBody.content[
				'application/json'
			].schema
		).toEqual(override)
	})
})
