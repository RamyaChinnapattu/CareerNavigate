// app/routes.ts
import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
    index("routes/home.tsx"),
    route('/auth', 'routes/auth.tsx'),
    route('/upload', 'routes/upload.tsx'),
    route('/resume/:id', 'routes/resume.tsx'),
    route('/wipe', 'routes/wipe.tsx'),
    route('/api/jobs', 'routes/api.jobs.ts'),
    route('/api/auth/login', 'routes/api.auth.login.ts'),
    route('/api/auth/register', 'routes/api.auth.register.ts'),
    route('/api/auth/logout', 'routes/api.auth.logout.ts'),
    route('/api/auth/me', 'routes/api.auth.me.ts'),
    route('/api/kv', 'routes/api.kv.ts'),
    route('/api/files', 'routes/api.files.ts'),
    route('/api/ai/chat', 'routes/api.ai.ts'),

    // NEW ROUTES
    route('/compass', 'routes/compass.tsx'), // For 1st year students
    route('/builder', 'routes/builder.tsx'), // For building from scratch


] satisfies RouteConfig;



