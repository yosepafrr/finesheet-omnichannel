<?php

namespace App\Console\Commands;

use App\Models\InternalStaff;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password;

class BootstrapSuperadmin extends Command
{
    protected $signature = 'staff:bootstrap {email} {--name=Superadmin}';

    protected $description = 'Buat Superadmin pertama untuk tim internal Finesheet';

    public function handle(): int
    {
        if (InternalStaff::exists()) {
            $this->error('Akun internal sudah tersedia. Gunakan dashboard Superadmin.');

            return self::FAILURE;
        }

        $validator = Validator::make([
            'name' => trim($this->option('name')),
            'email' => strtolower(trim($this->argument('email'))),
            'password' => $this->secret('Kata sandi sementara (minimal 12 karakter)'),
            'password_confirmation' => $this->secret('Ulangi kata sandi sementara'),
        ], [
            'name' => 'required|string|max:100',
            'email' => 'required|email|max:255',
            'password' => ['required', 'confirmed', Password::min(12), 'max:72'],
        ]);

        if ($validator->fails()) {
            $this->error($validator->errors()->first());

            return self::FAILURE;
        }

        DB::transaction(function () use ($validator) {
            if (DB::getDriverName() === 'pgsql') {
                DB::statement('LOCK TABLE internal_staff IN EXCLUSIVE MODE');
            }
            if (InternalStaff::exists()) {
                throw new \RuntimeException('Akun internal sudah tersedia.');
            }
            $staff = InternalStaff::create($validator->validated() + ['role' => 'superadmin']);
            $staff->recordEvent($staff->id, 'bootstrap');
        });

        $this->info('Superadmin dibuat. Masuk melalui /admin/login dan ganti kata sandi.');

        return self::SUCCESS;
    }
}
