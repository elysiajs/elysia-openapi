import type { OpenAPIV3 } from 'openapi-types'
import { ElysiaOpenAPIConfig } from '../types'
import { fragment, html, renderHtml, styleElement } from '../html'

export type RapiDocAttributeValue = string | number | boolean

const attributeName = /^[a-z][a-z0-9-]*$/

const renderAttributes = (
	attributes: Record<string, RapiDocAttributeValue | undefined>
) =>
	Object.entries(attributes)
		.filter(([, value]) => value !== undefined)
		.map(([name, value]) => {
			if (!attributeName.test(name))
				throw new Error(
					`[@elysiajs/openapi] Invalid RapiDoc attribute name "${name}"`
				)

			return renderHtml(html` ${name}="${String(value)}"`)
		})
		.join('')

export const RapiDocRender = (
	info: OpenAPIV3.InfoObject,
	config: NonNullable<ElysiaOpenAPIConfig['rapidoc']> & { specUrl: string },
	embedSpec?: string
): string => {
	const {
		version = '15',
		cdn = `https://cdn.jsdelivr.net/npm/rapidoc@${version}/dist/rapidoc-min.js`,
		customCss,
		attributes = {},
		specUrl
	} = config

	const element = fragment(
		`<rapi-doc${renderAttributes({
			...attributes,
			'spec-url': embedSpec ? undefined : specUrl
		})}></rapi-doc>`
	)

	// RapiDoc takes an inline spec through its loadSpec() method. The spec
	// goes in as a string for JSON.parse(): in an object literal, a
	// "__proto__" key would set the prototype instead of being a property.
	// Its url is where the spec is served, so that relative server URLs
	// resolve against it, as OpenAPI says (RapiDoc 15.2+; 15.1 ignores it
	// and resolves them against the page). "<" is escaped so that
	// "</script>" can't end the script.
	const script = (value: unknown) =>
		JSON.stringify(value).replace(/</g, '\\u003c')
	const loadEmbeddedSpec = embedSpec
		? fragment(`<script type="module">
      await customElements.whenDefined('rapi-doc')
      document.querySelector('rapi-doc').loadSpec(JSON.parse(${script(embedSpec)}), { url: ${script(specUrl)} })
    </script>`)
		: ''

	return renderHtml(html`<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${info.title}</title>
    <meta
        name="description"
        content="${info.description}"
    />
    <meta
        name="og:description"
        content="${info.description}"
    />
    <style>
      html, body { height: 100%; margin: 0; }
    </style>
    ${customCss ? styleElement(customCss) : ''}
    <script type="module" src="${cdn}" crossorigin></script>
</head>
<body>
    ${element}
    ${loadEmbeddedSpec}
</body>
</html>`)
}
