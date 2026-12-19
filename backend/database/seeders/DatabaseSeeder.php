<?php

namespace Database\Seeders;

use App\Models\Workspace;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        foreach ([
            ['name' => 'HR', 'description' => 'Policies, benefits, leave'],
            ['name' => 'Legal', 'description' => 'Contracts and compliance'],
            ['name' => 'Engineering', 'description' => 'Runbooks and manuals'],
        ] as $ws) {
            Workspace::firstOrCreate(['name' => $ws['name']], $ws);
        }
    }
}