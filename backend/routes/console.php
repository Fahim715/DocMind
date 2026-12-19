<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use App\Jobs\ProcessDocument;
use App\Models\Document;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('docmind:reindex', function () {
    Document::query()->each(fn (Document $d) => ProcessDocument::dispatch($d));
    $this->info('Queued '.Document::count().' documents for re-indexing.');
})->purpose('Re-index every document in the AI service');
