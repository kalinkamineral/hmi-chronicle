import catalog from './.cache/catalog.txt';
import { createGallery } from './service.mjs';

export default createGallery(JSON.parse(catalog));
