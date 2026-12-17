// In place of Vue's and Svelte's server renderers in a browser, which never calls them
export const render = () => ({ body: "" });
export const renderToString = async () => "";
