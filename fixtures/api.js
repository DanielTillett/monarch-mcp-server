import axios from 'axios';

axios.defaults.adapter = async (config) => {
  if (config.params?.q === 'incomplete') return { config, data: { total: 15, items: [] } };
  const { url, params } = config;
  const ok = (data) => ({ config, status: 200, data, headers: {} });
  function fail(status, data) {
    throw new axios.AxiosError('HTTP ' + status, undefined, config, null, {
      config,
      status,
      data,
    });
  }

  if (url === '/search') {
    if (params.q === 'bad') return ok({});
    if (params.q === 'offline') fail(503);
    return ok({ total: 1, items: [{ id: 'HP:0000001', name: 'Example' }] });
  }
  if (url === '/association') {
    if (params.entity)
      return ok({ total: 1, items: [{ subject: 'A', object: params.entity }] });
    if (params.subject)
      return ok({
        total: 150,
        items: [{ subject: params.subject, object: 'HP:0000002' }],
      });
    if (params.object)
      return ok({
        total: 1,
        items: [{ subject: 'HP:0000001', object: params.object }],
      });
  }
  throw new Error('Unexpected request ' + url);
};
