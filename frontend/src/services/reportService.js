import apiClient from './api.js';

const buildReportParams = (queryParams = {}) => {
  const params = {};
  if (queryParams.vehicleType) params.vehicleType = queryParams.vehicleType;
  if (queryParams.vehicleId) params.vehicleId = queryParams.vehicleId;
  if (queryParams.startDate) params.startDate = queryParams.startDate;
  if (queryParams.endDate) params.endDate = queryParams.endDate;
  if (queryParams.granularity) params.granularity = queryParams.granularity;
  if (queryParams.page !== undefined && queryParams.page !== null) params.page = queryParams.page;
  if (queryParams.limit !== undefined && queryParams.limit !== null) params.limit = queryParams.limit;
  if (queryParams.sortBy) params.sortBy = queryParams.sortBy;
  if (queryParams.sortOrder) params.sortOrder = queryParams.sortOrder;
  return params;
};

/**
 * Retrieve vehicle-wise, fleet-wide, and historical trend fuel efficiency metrics.
 * GET /api/reports/fuel-efficiency
 */
export const getFuelEfficiency = async (queryParams = {}, config = {}) => {
  const response = await apiClient.get('/reports/fuel-efficiency', {
    ...config,
    params: buildReportParams(queryParams)
  });
  return response.data?.data || null;
};

/**
 * Retrieve operational expenditure breakdown, reconciliation status, cost/km, and financial trends.
 * GET /api/reports/operating-costs
 */
export const getOperatingCosts = async (queryParams = {}, config = {}) => {
  const response = await apiClient.get('/reports/operating-costs', {
    ...config,
    params: buildReportParams(queryParams)
  });
  return response.data?.data || null;
};

/**
 * Retrieve vehicle-wise and fleet-wide ROI, operating surplus/margin, and data completeness metrics.
 * GET /api/reports/vehicle-performance
 */
export const getVehiclePerformance = async (queryParams = {}, config = {}) => {
  const response = await apiClient.get('/reports/vehicle-performance', {
    ...config,
    params: buildReportParams(queryParams)
  });
  return response.data?.data || null;
};

const parseFilenameFromHeader = (contentDisposition, fallbackName) => {
  if (!contentDisposition || typeof contentDisposition !== 'string') {
    return fallbackName;
  }
  const match = contentDisposition.match(/filename="?([^";]+)"?/i);
  if (!match || !match[1]) {
    return fallbackName;
  }
  const baseName = match[1].split(/[/\\]/).pop()?.trim();
  return baseName || fallbackName;
};

/**
 * Download a filtered report CSV via GET /api/reports/export using authenticated Axios Blob handling.
 * Prevents JSON error payloads from being saved as CSV and revokes temporary object URLs.
 */
export const exportReport = async (reportType, queryParams = {}, config = {}) => {
  try {
    const response = await apiClient.get('/reports/export', {
      ...config,
      params: {
        reportType,
        ...buildReportParams(queryParams)
      },
      responseType: 'blob'
    });

    const contentType = String(response.headers?.['content-type'] || '').toLowerCase();
    const blob = response.data instanceof Blob ? response.data : new Blob([response.data], { type: 'text/csv;charset=utf-8;' });

    if (contentType.includes('application/json')) {
      const text = await blob.text();
      let message = 'Unable to export report.';
      try {
        const parsed = JSON.parse(text);
        if (parsed?.message) message = parsed.message;
      } catch {
        // Ignore parse error and use default message
      }
      throw new Error(message);
    }

    const filename = parseFilenameFromHeader(
      response.headers?.['content-disposition'],
      `transitops-${reportType}.csv`
    );

    const objectUrl = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = objectUrl;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }

    return { filename };
  } catch (err) {
    if (err?.response?.data instanceof Blob) {
      try {
        const text = await err.response.data.text();
        const parsed = JSON.parse(text);
        if (parsed?.message) {
          throw new Error(parsed.message);
        }
      } catch (innerErr) {
        if (innerErr instanceof Error && innerErr.message && innerErr !== err) {
          throw innerErr;
        }
      }
    }
    throw err;
  }
};
