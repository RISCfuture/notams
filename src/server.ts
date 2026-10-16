import express, { Express } from 'express'
import compression from 'compression'
import * as Sentry from '@sentry/node'
import { logger } from './config/logger'
import { errorHandler } from './middleware/error-handler'
import { metricsMiddleware } from './middleware/metrics'
import healthRouter from './routes/health'
import metricsRouter from './routes/metrics'
import notamsRouter from './routes/notams'
import rootRouter from './routes/root'

export const createServer = (): Express => {
  const app = express()

  // Initialize Sentry if DSN is provided
  if (process.env.SENTRY_DSN) {
    Sentry.init({
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: {
          request: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
          response: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
        },
        httpBodies: [],
        urlQueryParams: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
        genAI: { inputs: false, outputs: false },
        databaseQueryData: false,
        graphQL: { document: false, variables: false },
      },
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV ?? 'development',
      tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
      integrations: [Sentry.expressIntegration()],
    })
  }

  // Owned by the app rather than assumed from the host: Fly's edge proxy gzips
  // responses today, but nothing in this repo guarantees that survives a platform
  // change or a move off Fly.
  app.use(compression())

  // Body parsing middleware
  app.use(express.json())
  app.use(express.urlencoded({ extended: true }))

  // Request logging
  app.use((req, _res, next) => {
    logger.debug(
      {
        method: req.method,
        path: req.path,
        query: req.query,
      },
      'Incoming request',
    )
    next()
  })

  // Metrics middleware (must be before routes to track request durations)
  app.use(metricsMiddleware)

  // Routes
  app.use('/', rootRouter)
  app.use('/', metricsRouter)
  app.use('/', healthRouter)
  app.use('/api', notamsRouter)

  // Error handling middleware (must be last)
  app.use(errorHandler)

  return app
}
