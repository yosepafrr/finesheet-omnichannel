<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AccessControlService;
use App\Services\AccountNotifications;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AccountNotificationController extends Controller
{
    public function index(Request $request, AccessControlService $access, AccountNotifications $notifications)
    {
        abort_unless($access->isOwnerMode($request), 403);

        return response()->json($notifications->forOwner($request->user()))->header('Cache-Control', 'private, no-store');
    }

    public function readAll(Request $request, AccessControlService $access)
    {
        abort_unless($access->isOwnerMode($request), 403);
        $data = $request->validate(['ids' => 'required|array|min:1', 'ids.*' => 'integer|distinct']);
        DB::table('account_notifications')->where('user_id', $request->user()->id)
            ->whereIn('id', $data['ids'])->whereNull('read_at')->update(['read_at' => now()]);

        return response()->noContent();
    }

    public function update(Request $request, int $id, AccessControlService $access)
    {
        abort_unless($access->isOwnerMode($request), 403);
        $data = $request->validate(['action' => 'required|in:read,popup']);
        $row = DB::table('account_notifications')->where('user_id', $request->user()->id)->where('id', $id);
        if ($data['action'] === 'popup') {
            $claimed = $row->where('event_key', 'like', 'payment:%')->where('issued_on', now('Asia/Jakarta')->toDateString())
                ->whereNull('popup_at')->whereNull('read_at')->update(['popup_at' => now()]);

            return response()->json(['claimed' => $claimed === 1]);
        }
        $row->whereNull('read_at')->update(['read_at' => now()]);

        return response()->noContent();
    }
}
