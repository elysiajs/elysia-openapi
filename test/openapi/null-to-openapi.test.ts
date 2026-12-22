import { describe, expect, it } from 'bun:test'
import { t } from 'elysia'
import { z } from 'zod'

import { nullToOpenApi, unwrapSchema, withHeaders } from '../../src/openapi'

describe('OpenAPI > nullToOpenAPI', () => {
	it('converts nullable union to nullable:true for OAS 3.0', () => {
		const schema = t.Object({
			promo_code: t.Optional(
				t.Union([t.String({ example: 'SUMMER20' }), t.Null()])
			)
		})

		const result = nullToOpenApi(schema as any, '3.0.3') as any

		expect(result.properties.promo_code).toMatchObject({
			type: 'string',
			example: 'SUMMER20',
			nullable: true
		})
	})

	it('converts nullable union to type:[string, null] for OAS 3.1', () => {
		const schema = t.Object({
			promo_code: t.Optional(
				t.Union([t.String({ example: 'SUMMER20' }), t.Null()])
			)
		})

		const result = nullToOpenApi(schema as any, '3.1.2') as any

		expect(result.properties.promo_code).toMatchObject({
			type: ['string', 'null'],
			example: 'SUMMER20'
		})
		expect(result.properties.promo_code.nullable).toBeUndefined()
	})

	describe('OAS 3.1 nullable unions', () => {
		const normalize = (schema: unknown) => nullToOpenApi(schema, '3.1.2')
		const string = { type: 'string' }
		const nil = { type: 'null' }
		const unset = { ...nil, description: 'Unset' }

		it('keeps nullable literals and enums as unions', () => {
			const literal = t.Nullable(t.Literal('ready'))
			for (const schema of [
				t.Union([t.Literal('ready'), t.Null()]),
				t.Union([t.Null(), t.Literal(0)]),
				t.Union([t.Literal(false), t.Null()]),
				literal
			]) {
				const expected = structuredClone(schema.anyOf)
				const result = normalize(schema)
				expect(result).toHaveProperty('anyOf', expected)
				expect(result).not.toHaveProperty('nullable')
			}
			expect(literal).toHaveProperty('nullable', true)
			const tags = t.Nullable(t.Union([t.Literal('a'), t.Literal('b')]))
			const result = unwrapSchema(tags, undefined, 'input', '3.1.2')
			expect(result).toHaveProperty('anyOf', [{ ...string, enum: ['a', 'b'] }, nil])
			expect(result).not.toHaveProperty('nullable')
		})

		it('compacts plain nullable types without mutating the input', () => {
			const code = t.String({ minLength: 1 })
			const object = t.Object({ a: t.String() })
			for (const branch of [code, object, t.Array(t.String())]) {
				const result = normalize(t.Nullable(branch))
				expect(result).toMatchObject({ ...branch, type: [branch.type, 'null'] })
				expect(result).not.toHaveProperty('anyOf')
				expect(result).not.toHaveProperty('nullable')
			}
			const zod = z.object({ a: z.string() }).nullable()
			const result = unwrapSchema(zod, undefined, 'input', '3.1.2')
			expect(result).toMatchObject({
				$schema: 'https://json-schema.org/draft/2020-12/schema',
				type: ['object', 'null'],
				properties: { a: string }
			})
			expect(result).not.toHaveProperty('anyOf')

			const type = ['string', 'null']
			const input = normalize(t.Nullable(t.String(), { error: 'Invalid' }))
			expect(input).toMatchObject({ type, error: 'Invalid' })
			expect(input).not.toHaveProperty('anyOf')
			expect(input).not.toHaveProperty('nullable')

			const headers = { 'x-request-id': t.String() }
			const response = withHeaders(t.Nullable(t.String()), headers)
			const body = unwrapSchema(response, undefined, 'output', '3.1.2')
			expect(body).toMatchObject({ type, headers })
			expect(body).not.toHaveProperty('anyOf')

			expect(normalize({ oneOf: [nil, string] })).toEqual({ type })
			const anyOf = [{ ...string, minLength: 1 }, { ...nil, '~kind': 'Null' }]
			const schema = { title: 'Code', anyOf }
			const before = structuredClone(schema)
			expect(normalize(schema)).toEqual({ title: 'Code', type, minLength: 1 })
			expect(schema).toEqual(before)
		})

		it('preserves constraints, null annotations and oneOf exclusivity', () => {
			for (const schema of [
				{ anyOf: [{ ...string, enum: ['a', 'b'] }, nil] },
				{ anyOf: [{ ...string, allOf: [{ pattern: '^a' }] }, nil] },
				{ anyOf: [{ ...string, not: nil }, nil] },
				{ anyOf: [{ ...string, $id: 'name' }, nil] },
				t.Union([t.String({ nullable: false }), t.Null()]),
				{ anyOf: [string, unset] },
				{ anyOf: [string, { type: 'number' }, nil] },
				{ oneOf: [string, nil, nil] }
			])
				expect(normalize(schema)).toEqual(schema)
		})

		it('keeps outer constraints separate and normalizes nested unions', () => {
			const text = z.string().describe('inner').nullable().describe('outer')
			expect(unwrapSchema(text, undefined, 'input', '3.1.2')).toMatchObject({
				description: 'outer',
				anyOf: [{ ...string, description: 'inner' }, nil]
			})
			const anyOf = [{ type: 'object', properties: { x: string } }, nil]
			const schema = { additionalProperties: false, anyOf }
			expect(normalize(schema)).toEqual(schema)

			const status = t.Union([t.Literal('ready'), t.Null()])
			const object = t.Object({ status, name: t.Nullable(t.String()) })
			const name = { type: ['string', 'null'] }
			expect(normalize({ oneOf: [object, unset] })).toMatchObject({
				oneOf: [{ properties: { status, name } }, unset]
			})
		})
	})

	it('does not treat metadata objects like default as schemas in OAS 3.0', () => {
		const schema = {
			type: 'object',
			properties: {
				promo_code: {
					anyOf: [{ type: 'string' }, { type: 'null' }]
				}
			},
			default: {
				type: 'null',
				reason: 'metadata'
			}
		}

		const result = nullToOpenApi(schema as any, '3.0.3') as any

		expect(result.properties.promo_code).toMatchObject({
			type: 'string',
			nullable: true
		})
		expect(result.default).toEqual({
			type: 'null',
			reason: 'metadata'
		})
	})

	it('does not treat metadata objects like default as schemas in OAS 3.1', () => {
		const schema = {
			type: 'object',
			properties: {
				promo_code: {
					anyOf: [{ type: 'string' }, { type: 'null' }]
				}
			},
			default: {
				type: 'null',
				reason: 'metadata'
			}
		}

		const result = nullToOpenApi(schema as any, '3.1.2') as any

		expect(result.properties.promo_code).toMatchObject({
			type: ['string', 'null']
		})
		expect(result.default).toEqual({
			type: 'null',
			reason: 'metadata'
		})
	})
})
