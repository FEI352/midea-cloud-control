import '../renderer/src/styles/theme.css'

import { installWebApi } from './web-api-bootstrap'

// Install window.api synchronously BEFORE any renderer module evaluates top-level window.api bindings.
installWebApi()

import('../renderer/src/main').catch((error: unknown) => {
  console.error('midea-web: failed to load renderer entry', error)
})
