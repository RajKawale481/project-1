param([Parameter(Mandatory=$true)][string]$Port)
$ErrorActionPreference = 'Stop'
$serial = [System.IO.Ports.SerialPort]::new($Port, 115200, [System.IO.Ports.Parity]::None, 8, [System.IO.Ports.StopBits]::One)
$serial.NewLine = "`n"
$serial.ReadTimeout = 10000
$serial.WriteTimeout = 10000
try {
    $serial.Open()
    Start-Sleep -Seconds 2
    $serial.DiscardInBuffer()
    while ($null -ne ($line = [Console]::ReadLine())) {
        try {
            $serial.WriteLine($line)
            $reply = $serial.ReadLine().TrimEnd("`r")
            [Console]::WriteLine($reply)
        } catch {
            [Console]::WriteLine('ERR Serial communication failed. Check the USB connection and restart.')
            break
        }
    }
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
} finally {
    if ($serial.IsOpen) { $serial.Close() }
    $serial.Dispose()
}
