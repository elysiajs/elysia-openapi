import { describe, expect, it } from 'bun:test'
import Ajv2020 from 'ajv/dist/2020'
import { t } from 'elysia'
import { z } from 'zod'

import { nullToOpenApi, unwrapSchema } from '../../src/openapi'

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
		const string = { type: 'string' }
		const nil = { type: 'null' }

		it.each(['ready', 1, 0, false, ''])('keeps literal %j or null', (value) => {
			const literal = t.Literal(value)
			for (const schema of [
				t.Union([literal, t.Null()]),
				t.Union([t.Null(), literal]),
				t.Nullable(literal)
			]) {
				const result = nullToOpenApi(schema, '3.1.2')
				expect(result.anyOf).toEqual(schema.anyOf)
				expect(result).not.toHaveProperty('nullable')
			}
		})

		it('validates a nullable literal under JSON Schema 2020-12', () => {
			const schema = t.Nullable(t.Literal('ready'))
			const ajv = new Ajv2020({ strictSchema: false })
			const validate = ajv.compile(nullToOpenApi(schema, '3.1.2'))
			expect(validate(null)).toBe(true)
			expect(validate('ready')).toBe(true)
			expect(validate('other')).toBe(false)
		})

		it('compacts nullable Elysia objects and arrays on the first pass', () => {
			for (const branch of [
				t.Object({ a: t.String() }),
				t.Array(t.String())
			]) {
				const result = nullToOpenApi(t.Nullable(branch), '3.1.2')
				expect(result).toMatchObject({
					...branch,
					type: [branch.type, 'null']
				})
				expect(result).not.toHaveProperty('anyOf')
				expect(result).not.toHaveProperty('nullable')
			}
		})

		it.each([
			['object', z.object({ a: z.string() }).nullable()],
			['array', z.array(z.string()).nullable()]
		] as const)('compacts a nullable Zod %s', (type, schema) => {
			const before = schema.toJSONSchema({ io: 'input' })
			const result = unwrapSchema(schema, undefined, 'input', '3.1.2')
			expect(result).toMatchObject({
				$schema: 'https://json-schema.org/draft/2020-12/schema',
				type: [type, 'null']
			})
			expect(result).not.toHaveProperty('anyOf')
			expect(schema.toJSONSchema({ io: 'input' })).toEqual(before)
		})

		it('keeps nullable: false on the non-null branch', () => {
			const schema = t.Union([t.String({ nullable: false }), t.Null()])
			const result = nullToOpenApi(schema, '3.1.2')
			expect(result.anyOf).toEqual(schema.anyOf)

			const validate = new Ajv2020({ strictSchema: false }).compile(result)
			expect(validate('ok')).toBe(true)
			expect(validate(null)).toBe(true)
			expect(validate(123)).toBe(false)
		})

		it('normalizes nullable schemas in unevaluatedItems', () => {
			const schema = {
				type: 'array',
				prefixItems: [t.Number()],
				unevaluatedItems: t.Nullable(t.Literal('ready'))
			}
			const result = nullToOpenApi(schema, '3.1.2')
			expect(result.unevaluatedItems).not.toHaveProperty('nullable')

			const ajv = new Ajv2020({ strictSchema: false, strictTuples: false })
			const validate = ajv.compile(result)
			expect(validate([1, null])).toBe(true)
			expect(validate([1, 'ready'])).toBe(true)
			expect(validate([1, 'other'])).toBe(false)
		})

		it.each([false, true])(
			'preserves unevaluatedItems: %j',
			(unevaluatedItems) => {
				const schema = { type: 'array', unevaluatedItems }
				expect(nullToOpenApi(schema, '3.1.2')).toEqual(schema)
			}
		)

		it('preserves constraints that also apply to null or change scope', () => {
			for (const constraint of [
				{ enum: ['a', 'b'] },
				{ not: nil },
				{ $ref: '#/$defs/name' },
				{ $dynamicRef: '#name' },
				{ $id: 'name' },
				{ allOf: [string] },
				{ anyOf: [string] },
				{ oneOf: [string] },
				{ if: nil, then: false },
				{ then: false },
				{ else: false }
			]) {
				const schema = { anyOf: [{ ...string, ...constraint }, nil] }
				expect(nullToOpenApi(schema, '3.1.2')).toEqual(schema)
			}
		})

		it('preserves constrained null branches and oneOf exclusivity', () => {
			for (const schema of [
				{ oneOf: [{ ...string, const: 'ready' }, nil] },
				{ oneOf: [string, nil, nil] },
				{ anyOf: [string, { ...nil, description: 'Unset' }] },
				{ anyOf: [string, { ...nil, not: nil }] }
			])
				expect(nullToOpenApi(schema, '3.1.2')).toEqual(schema)
		})

		it('keeps outer constraints and annotations separate', () => {
			const anyOf = [{ ...string, description: 'Inner', minLength: 1 }, nil]
			for (const schema of [
				{ anyOf, type: 'string' },
				{ anyOf, description: 'Outer' },
				{ anyOf, minLength: 0 },
				{ anyOf, oneOf: [string, nil] },
				{ anyOf, additionalProperties: false },
				{
					properties: { x: string },
					anyOf: [{ type: 'object', additionalProperties: false }, nil]
				},
				{
					prefixItems: [string],
					anyOf: [{ type: 'array', items: false }, nil]
				}
			])
				expect(nullToOpenApi(schema, '3.1.2')).toEqual(schema)
		})

		it('normalizes properties inside a preserved union', () => {
			const status = t.Union([t.Literal('ready'), t.Null()])
			const schema = {
				oneOf: [
					t.Object({ status, name: t.Nullable(t.String()) }),
					{ ...nil, description: 'Unset' }
				]
			}
			expect(nullToOpenApi(schema, '3.1.2')).toMatchObject({
				oneOf: [
					{ properties: { status, name: { type: ['string', 'null'] } } },
					{ type: 'null', description: 'Unset' }
				]
			})
		})

		it('still compacts plain nullable types in either order', () => {
			for (const schema of [
				t.Nullable(t.String()),
				t.Union([t.Null(), t.String()]),
				{ oneOf: [nil, string] },
				{ anyOf: [string, nil, nil] }
			]) {
				const result = nullToOpenApi(schema, '3.1.2')
				expect(result).toMatchObject({ type: ['string', 'null'] })
				expect(result).not.toHaveProperty('nullable')
				expect(result).not.toHaveProperty('anyOf')
				expect(result).not.toHaveProperty('oneOf')
			}
			const schema = {
				title: 'Code',
				anyOf: [{ ...string, minLength: 1 }, { ...nil, '~kind': 'Null' }]
			}
			expect(nullToOpenApi<unknown>(schema, '3.1.2')).toEqual({
				title: 'Code',
				type: ['string', 'null'],
				minLength: 1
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
