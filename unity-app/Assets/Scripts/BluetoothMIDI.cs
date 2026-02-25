using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using System.IO.Ports;

/// <summary>
/// Bluetooth MIDI Bridge - Handles BT Serial communication with ESP32
/// Quest 1 uses Bluetooth Classic SPP (Serial Port Profile)
/// Protocol: <START><NOTE><VEL><CMD><END> = 5 bytes
/// </summary>
public class BluetoothMIDI : MonoBehaviour
{
    [Header("Bluetooth Settings")]
    public string deviceName = "VR-Piano-ESP32";
    public string deviceAddress = "";
    public int baudRate = 115200;
    public int connectionTimeout = 5000;

    [Header("Protocol Constants")]
    public const byte FRAME_START = 0xAA;
    public const byte FRAME_END = 0x55;
    public const byte CMD_NOTE_ON = 0x01;
    public const byte CMD_NOTE_OFF = 0x02;
    public const byte CMD_KEEPALIVE = 0xFF;

    [Header("Debug")]
    public bool showDebugLogs = true;
    public bool simulateConnection = false;

    // Connection state
    public bool IsConnected { get; private set; } = false;
    private bool isConnecting = false;
    private AndroidJavaObject bluetoothConnector = null;
    private Queue<byte[]> outgoingQueue = new Queue<byte[]>();
    private float lastKeepAlive = 0f;
    private const float KEEPALIVE_INTERVAL = 1.0f;

    // Events
    public event Action OnConnected;
    public event Action OnDisconnected;
    public event Action<string> OnError;

    void Start()
    {
        if (Application.platform == RuntimePlatform.Android)
        {
            InitializeBluetooth();
        }
        else
        {
            Debug.Log("[BluetoothMIDI] Not on Android platform. Using simulation mode.");
            if (simulateConnection)
            {
                IsConnected = true;
            }
        }
    }

    void Update()
    {
        if (!IsConnected && !isConnecting && Application.platform == RuntimePlatform.Android)
        {
            StartCoroutine(ConnectToDevice());
        }

        // Send keepalive
        if (IsConnected && Time.time - lastKeepAlive > KEEPALIVE_INTERVAL)
        {
            SendKeepAlive();
            lastKeepAlive = Time.time;
        }

        // Process outgoing queue
        while (outgoingQueue.Count > 0)
        {
            byte[] frame = outgoingQueue.Dequeue();
            SendFrame(frame);
        }
    }

    void InitializeBluetooth()
    {
        Debug.Log("[BluetoothMIDI] Initializing Bluetooth...");

        try
        {
            using (AndroidJavaClass unityPlayer = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
            {
                AndroidJavaObject currentActivity = unityPlayer.GetStatic<AndroidJavaObject>("currentActivity");

                // Check Bluetooth permissions
                if (!HasPermission("android.permission.BLUETOOTH"))
                {
                    RequestPermission("android.permission.BLUETOOTH");
                }
                if (!HasPermission("android.permission.BLUETOOTH_ADMIN"))
                {
                    RequestPermission("android.permission.BLUETOOTH_ADMIN");
                }
#if UNITY_2020_2_OR_NEWER
                if (!HasPermission("android.permission.BLUETOOTH_CONNECT"))
                {
                    RequestPermission("android.permission.BLUETOOTH_CONNECT");
                }
#endif
            }
        }
        catch (Exception e)
        {
            LogError($"Bluetooth initialization failed: {e.Message}");
        }
    }

    bool HasPermission(string permission)
    {
        using (AndroidJavaClass unityPlayer = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
        {
            AndroidJavaObject currentActivity = unityPlayer.GetStatic<AndroidJavaObject>("currentActivity");
            int result = currentActivity.Call<int>("checkSelfPermission", permission);
            return result == 0; // PackageManager.PERMISSION_GRANTED
        }
    }

    void RequestPermission(string permission)
    {
        using (AndroidJavaClass unityPlayer = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
        {
            AndroidJavaObject currentActivity = unityPlayer.GetStatic<AndroidJavaObject>("currentActivity");
            currentActivity.Call("requestPermissions", new string[] { permission }, 0);
        }
    }

    IEnumerator ConnectToDevice()
    {
        isConnecting = true;
        Debug.Log($"[BluetoothMIDI] Connecting to {deviceName}...");

        // Android Bluetooth connection via Java plugin
        yield return StartCoroutine(ConnectAndroidBT());

        isConnecting = false;
    }

    IEnumerator ConnectAndroidBT()
    {
        try
        {
            using (AndroidJavaClass bluetoothAdapter = new AndroidJavaClass("android.bluetooth.BluetoothAdapter"))
            {
                AndroidJavaObject adapter = bluetoothAdapter.CallStatic<AndroidJavaObject>("getDefaultAdapter");

                if (adapter == null)
                {
                    LogError("Bluetooth not supported on this device");
                    yield break;
                }

                if (!adapter.Call<bool>("isEnabled"))
                {
                    LogError("Bluetooth is disabled. Please enable Bluetooth.");
                    yield break;
                }

                // Get paired devices
                AndroidJavaObject pairedDevices = adapter.Call<AndroidJavaObject>("getBondedDevices");
                AndroidJavaObject[] devices = pairedDevices.Call<AndroidJavaObject[]>("toArray");

                AndroidJavaObject targetDevice = null;

                foreach (var device in devices)
                {
                    string name = device.Call<string>("getName");
                    string address = device.Call<string>("getAddress");

                    if (name == deviceName || address == deviceAddress)
                    {
                        targetDevice = device;
                        Debug.Log($"[BluetoothMIDI] Found device: {name} [{address}]");
                        break;
                    }
                }

                if (targetDevice == null)
                {
                    LogError($"Device '{deviceName}' not found in paired devices.");
                    yield break;
                }

                // Create Bluetooth socket
                AndroidJavaObject socket = targetDevice.Call<AndroidJavaObject>("createRfcommSocketToServiceRecord",
                    new AndroidJavaObject("java.util.UUID", "00001101-0000-1000-8000-00805F9B34FB"));

                socket.Call("connect");

                // Get input/output streams
                AndroidJavaObject outputStream = socket.Call<AndroidJavaObject>("getOutputStream");

                bluetoothConnector = new AndroidJavaObject("com.vrmidi.BluetoothBridge", socket, outputStream);

                IsConnected = true;
                OnConnected?.Invoke();
                Debug.Log("[BluetoothMIDI] Connected successfully!");
            }
        }
        catch (Exception e)
        {
            LogError($"Connection failed: {e.Message}");
            IsConnected = false;
        }

        yield return null;
    }

    /// <summary>
    /// Send Note On message
    /// </summary>
    public void SendNoteOn(int note, int velocity)
    {
        if (note < 0 || note > 127) return;
        if (velocity < 1 || velocity > 127) velocity = 100;

        byte[] frame = new byte[]
        {
            FRAME_START,
            (byte)note,
            (byte)velocity,
            CMD_NOTE_ON,
            FRAME_END
        };

        outgoingQueue.Enqueue(frame);

        if (showDebugLogs)
        {
            Debug.Log($"[BluetoothMIDI] Queue NOTE_ON: note={note}, vel={velocity}");
        }
    }

    /// <summary>
    /// Send Note Off message
    /// </summary>
    public void SendNoteOff(int note)
    {
        if (note < 0 || note > 127) return;

        byte[] frame = new byte[]
        {
            FRAME_START,
            (byte)note,
            0, // velocity 0 = note off
            CMD_NOTE_OFF,
            FRAME_END
        };

        outgoingQueue.Enqueue(frame);

        if (showDebugLogs)
        {
            Debug.Log($"[BluetoothMIDI] Queue NOTE_OFF: note={note}");
        }
    }

    void SendKeepAlive()
    {
        byte[] frame = new byte[]
        {
            FRAME_START,
            0,
            0,
            CMD_KEEPALIVE,
            FRAME_END
        };

        SendFrame(frame);
    }

    void SendFrame(byte[] frame)
    {
        if (!IsConnected && !simulateConnection) return;

        if (simulateConnection)
        {
            Debug.Log($"[BluetoothMIDI] SIMULATE: {BitConverter.ToString(frame)}");
            return;
        }

        try
        {
            if (bluetoothConnector != null)
            {
                bluetoothConnector.Call("write", frame);
            }
        }
        catch (Exception e)
        {
            LogError($"Send failed: {e.Message}");
            IsConnected = false;
            OnDisconnected?.Invoke();
        }
    }

    /// <summary>
    /// Send all notes off (emergency stop)
    /// </summary>
    public void SendAllNotesOff()
    {
        for (int i = 0; i < 128; i++)
        {
            SendNoteOff(i);
        }
    }

    void LogError(string message)
    {
        Debug.LogError($"[BluetoothMIDI] {message}");
        OnError?.Invoke(message);
    }

    void OnDestroy()
    {
        SendAllNotesOff();

        if (bluetoothConnector != null)
        {
            try
            {
                bluetoothConnector.Call("close");
            }
            catch { }
            bluetoothConnector = null;
        }

        IsConnected = false;
    }
}
