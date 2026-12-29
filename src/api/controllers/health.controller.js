const { getHealthStatus } = require('../services/health.service');

async function getHealth(req, res, next) {
  try {
    const health = await getHealthStatus();
    const isHealthy = health.status === 'ok';

    return res.status(isHealthy ? 200 : 503).json({
      data: health,
      meta: {},
      error: isHealthy
        ? null
        : {
            code: 'SERVICE_UNAVAILABLE',
            message: 'One or more dependencies are unavailable',
          },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getHealth,
};
