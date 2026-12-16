package io.github.astudentinearth.darkwrite;

import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Asks for access to the local network. From Android 17, apps that target it
 * can't reach addresses such as 192.168.x.x without this permission; their
 * connections just time out. Most Darkwrite servers live on such addresses.
 */
@CapacitorPlugin(
    name = "LocalNetwork",
    permissions = @Permission(strings = { LocalNetworkPlugin.PERMISSION }, alias = LocalNetworkPlugin.ALIAS)
)
public class LocalNetworkPlugin extends Plugin {

    static final String PERMISSION = "android.permission.ACCESS_LOCAL_NETWORK";
    static final String ALIAS = "localNetwork";
    /** Android 17, the first version that guards the local network. */
    private static final int GUARDED_FROM_SDK = 37;

    @PluginMethod
    public void request(PluginCall call) {
        if (Build.VERSION.SDK_INT < GUARDED_FROM_SDK || getPermissionState(ALIAS) == PermissionState.GRANTED) {
            resolve(call, true);
            return;
        }
        requestPermissionForAlias(ALIAS, call, "onPermissionResult");
    }

    @PermissionCallback
    private void onPermissionResult(PluginCall call) {
        resolve(call, getPermissionState(ALIAS) == PermissionState.GRANTED);
    }

    private void resolve(PluginCall call, boolean granted) {
        JSObject result = new JSObject();
        result.put("granted", granted);
        call.resolve(result);
    }
}
