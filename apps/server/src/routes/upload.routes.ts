import { Router } from 'express';
import { UPLOAD_FIELD_NAME } from '../config/constants.js';
import { handleUpload } from '../controllers/upload.controller.js';
import { uploadRateLimiter } from '../middleware/rate-limit.middleware.js';
import { csvUpload } from '../middleware/upload.middleware.js';

export const uploadRouter = Router();

uploadRouter.post('/', uploadRateLimiter, csvUpload.single(UPLOAD_FIELD_NAME), handleUpload);
