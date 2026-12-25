<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,nofollow">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>Tim Internal · Finesheet</title>
    <script>window.internalStaff = {{ Illuminate\Support\Js::from($data) }};</script>
    @php
        if (!in_array(request()->getHost(), ['localhost', '127.0.0.1'])) {
            \Illuminate\Support\Facades\Vite::useHotFile(storage_path('vite.hot'));
        }
    @endphp
    @viteReactRefresh
    @vite(['resources/css/app.css', 'resources/js/internal.jsx'])
</head>
<body>
    <div id="app"></div>
</body>
</html>
