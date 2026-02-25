package com.vrmidi;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.util.Log;
import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;

/**
 * Bluetooth Bridge for Unity - Android Plugin
 * Handles Bluetooth Serial connection to ESP32
 */
public class BluetoothBridge {
    private static final String TAG = "VR-MIDI-BT";
    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    
    private BluetoothSocket socket;
    private OutputStream outputStream;
    private boolean isConnected = false;
    
    public BluetoothBridge(BluetoothSocket socket, OutputStream outputStream) {
        this.socket = socket;
        this.outputStream = outputStream;
        this.isConnected = true;
    }
    
    /**
     * Write bytes to Bluetooth Serial
     */
    public void write(byte[] data) {
        if (!isConnected || outputStream == null) {
            Log.e(TAG, "Cannot write - not connected");
            return;
        }
        
        try {
            outputStream.write(data);
            outputStream.flush();
        } catch (IOException e) {
            Log.e(TAG, "Write failed: " + e.getMessage());
            isConnected = false;
        }
    }
    
    /**
     * Close connection
     */
    public void close() {
        isConnected = false;
        
        try {
            if (outputStream != null) {
                outputStream.close();
            }
            if (socket != null) {
                socket.close();
            }
        } catch (IOException e) {
            Log.e(TAG, "Close failed: " + e.getMessage());
        }
    }
    
    public boolean isConnected() {
        return isConnected && socket != null && socket.isConnected();
    }
}
