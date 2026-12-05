import { Elysia } from 'elysia'
import { greet } from '../shared'

export const app = new Elysia().get('/greet', () => greet('elysia'))
